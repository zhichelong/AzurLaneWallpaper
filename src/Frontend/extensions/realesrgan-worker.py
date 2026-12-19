"""JSON-lines adapter. Source files and user environments are never modified."""
import argparse, json, sys, time, types
from pathlib import Path

def emit(**value):
    print(json.dumps(value, ensure_ascii=True), flush=True)

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--probe', action='store_true')
    p.add_argument('--request')
    args = p.parse_args()
    import torch
    # BasicSR 1.4.2 imports a torchvision module removed from modern torchvision.
    # Supply the relocated function in this child process only.
    import torchvision.transforms.functional as functional
    shim = types.ModuleType('torchvision.transforms.functional_tensor')
    shim.rgb_to_grayscale = functional.rgb_to_grayscale
    sys.modules.setdefault('torchvision.transforms.functional_tensor', shim)
    import cv2
    import numpy as np
    from realesrgan import RealESRGANer
    from basicsr.archs.rrdbnet_arch import RRDBNet
    if args.probe:
        emit(type='probe', torch=torch.__version__, cuda=torch.cuda.is_available(),
             device=torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU')
        return
    request = json.loads(Path(args.request).read_text('utf-8-sig'))
    name = request['model']
    if name in ('realesr-animevideov3', 'realesr-general-x4v3'):
        from realesrgan.archs.srvgg_arch import SRVGGNetCompact
        model = SRVGGNetCompact(num_in_ch=3,num_out_ch=3,num_feat=64,
                               num_conv=16 if name=='realesr-animevideov3' else 32,upscale=4,act_type='prelu')
        native=4
    else:
        native=2 if name=='RealESRGAN_x2plus' else 4
        model=RRDBNet(num_in_ch=3,num_out_ch=3,num_feat=64,
                      num_block=6 if name=='RealESRGAN_x4plus_anime_6B' else 23,num_grow_ch=32,scale=native)
    cuda=torch.cuda.is_available() and request.get('device','auto')!='cpu'
    up=RealESRGANer(scale=native,model_path=request['modelPath'],model=model,
                   tile=request.get('tile',256),tile_pad=10,pre_pad=0,
                   half=request.get('half',True) and cuda,device=torch.device('cuda:'+str(request.get('gpu',0)) if cuda else 'cpu'))
    # Package versions differ in whether tile_process reports progress. Wrap its
    # per-tile inference to expose real work, including retries and alpha passes.
    forward=model.forward
    tile_count=0
    tile_total=1
    image_index=0
    def report_forward(*a,**kw):
        nonlocal tile_count
        try:
            result=forward(*a,**kw)
        except RuntimeError as error:
            # Some upstream versions catch RuntimeError inside the tile loop
            # and may reuse the previous tile. Fail this image atomically.
            raise ValueError('Model inference failed: '+str(error)) from error
        tile_count+=1
        emit(type='tile',done=tile_count,total=tile_total,index=image_index,count=len(request['files']))
        return result
    model.forward=report_forward
    failures=0
    for index, row in enumerate(request['files']):
        image_index=index
        emit(type='image',index=index,total=len(request['files']),file=row['input'])
        tile_count=0
        try:
            image=cv2.imdecode(np.fromfile(row['input'],dtype=np.uint8),cv2.IMREAD_UNCHANGED)
            if image is None: raise RuntimeError('Cannot decode image')
            import math
            tile=request.get('tile',256)
            tile_total=math.ceil(image.shape[1]/tile)*math.ceil(image.shape[0]/tile)
            if image.ndim==3 and image.shape[2]==4 and request.get('alpha')=='realesrgan':tile_total*=2
            # Treat premultiplied atlas RGB as straight alpha while restoring,
            # then return to its original representation before the GL upload.
            pma=row.get('pma',False) and image.ndim==3 and image.shape[2]==4
            if pma:
                image=image.copy()
                alpha=image[:,:,3:4].astype(np.float32)/255
                image[:,:,:3]=np.clip(image[:,:,:3].astype(np.float32)/np.maximum(alpha,1/255),0,255).astype(np.uint8)
            out,_=up.enhance(image,outscale=request['scale'],alpha_upsampler=request.get('alpha','bicubic'))
            if out.shape[1]!=image.shape[1]*request['scale'] or out.shape[0]!=image.shape[0]*request['scale']:
                raise RuntimeError('Unexpected output dimensions')
            if pma:out[:,:,:3]=np.rint(out[:,:,:3].astype(np.float32)*(out[:,:,3:4].astype(np.float32)/255)).astype(np.uint8)
            target=Path(row['output']);target.parent.mkdir(parents=True,exist_ok=True)
            ok,buffer=cv2.imencode('.png',out,[cv2.IMWRITE_PNG_COMPRESSION,3])
            if not ok:raise RuntimeError('Cannot encode PNG')
            buffer.tofile(str(target))
            emit(type='saved',index=index,total=len(request['files']),file=str(target))
        except Exception as e:
            emit(type='error',index=index,error=str(e));failures+=1
    if failures:raise RuntimeError(f'{failures} image(s) failed')
    emit(type='complete',count=len(request['files']))

if __name__=='__main__':
    try:main()
    except Exception as e:
        emit(type='error',error=str(e));sys.exit(1)
