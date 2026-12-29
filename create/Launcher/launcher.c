#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <wchar.h>
static int check_update(const wchar_t* root){
 wchar_t path[32768],worker[32768],command[32768];
 swprintf(path,32768,L"%ls\\.alw-update\\install.lock",root);
 HANDLE lock=CreateFileW(path,GENERIC_READ,0,NULL,OPEN_EXISTING,FILE_ATTRIBUTE_NORMAL,NULL);
 if(lock==INVALID_HANDLE_VALUE){
  DWORD error=GetLastError();if(error==ERROR_FILE_NOT_FOUND||error==ERROR_PATH_NOT_FOUND)return 0;
  MessageBoxW(NULL,L"An update is in progress or its files are unavailable.\n正在安装更新，或更新目录无法访问。",L"AzurLane Wallpaper",MB_ICONINFORMATION);return 1;
 }
 swprintf(path,32768,L"%ls\\.alw-update\\transaction.json",root);
 BOOL recover=GetFileAttributesW(path)!=INVALID_FILE_ATTRIBUTES;
 swprintf(path,32768,L"%ls\\.alw-update\\stage",root);
 recover=recover||GetFileAttributesW(path)!=INVALID_FILE_ATTRIBUTES;
 swprintf(path,32768,L"%ls\\.alw-update\\backup",root);
 recover=recover||GetFileAttributesW(path)!=INVALID_FILE_ATTRIBUTES;CloseHandle(lock);
 if(!recover)return 0;
 swprintf(worker,32768,L"%ls\\.alw-update\\AzurLaneUpdater.exe",root);
 if(wcslen(worker)+16>=32768)return 1;
 swprintf(command,32768,L"\"%ls\" --recover",worker);
 STARTUPINFOW startup={sizeof(startup)};PROCESS_INFORMATION process={0};
 if(CreateProcessW(worker,command,NULL,NULL,FALSE,CREATE_NO_WINDOW,NULL,root,&startup,&process)){
  CloseHandle(process.hThread);CloseHandle(process.hProcess);
 }else MessageBoxW(NULL,L"Could not recover the interrupted update.\n无法恢复上次中断的更新。",L"AzurLane Wallpaper",MB_ICONERROR);
 return 1;
}
int WINAPI wWinMain(HINSTANCE a,HINSTANCE b,PWSTR unused,int show){
 wchar_t root[32768],app[32768],command[32768];GetModuleFileNameW(NULL,root,32768);wchar_t* end=wcsrchr(root,L'\\');if(!end)return 1;*end=0;
 if(check_update(root))return 0;
 swprintf(app,32768,L"%ls\\dependencies\\app\\AzurLaneWallpaper.exe",root);
 if(GetFileAttributesW(app)==INVALID_FILE_ATTRIBUTES){MessageBoxW(NULL,L"Missing dependencies/app/AzurLaneWallpaper.exe. Please extract the complete archive.\n请完整解压压缩包后再运行。",L"AzurLane Wallpaper",MB_ICONERROR);return 2;}
 wchar_t* args=GetCommandLineW();if(*args==L'\"'){args++;while(*args&&*args!=L'\"')args++;if(*args)args++;}else while(*args&&*args!=L' ')args++;while(*args==L' ')args++;
 if(wcslen(app)+wcslen(args)+5>=32768)return 3;swprintf(command,32768,L"\"%ls\" %ls",app,args);
 STARTUPINFOW startup={sizeof(startup)};PROCESS_INFORMATION process={0};HANDLE job=CreateJobObjectW(NULL,NULL);
 JOBOBJECT_EXTENDED_LIMIT_INFORMATION limit={0};limit.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE|JOB_OBJECT_LIMIT_BREAKAWAY_OK;if(job)SetInformationJobObject(job,JobObjectExtendedLimitInformation,&limit,sizeof(limit));
 if(!CreateProcessW(app,command,NULL,NULL,FALSE,CREATE_SUSPENDED,NULL,root,&startup,&process)){wchar_t msg[500];swprintf(msg,500,L"Unable to start the application (Windows error %lu).\n程序启动失败，请检查文件是否完整。",GetLastError());MessageBoxW(NULL,msg,L"AzurLane Wallpaper",MB_ICONERROR);if(job)CloseHandle(job);return 4;}
 if(job&&!AssignProcessToJobObject(job,process.hProcess)){CloseHandle(job);job=NULL;}ResumeThread(process.hThread);CloseHandle(process.hThread);WaitForSingleObject(process.hProcess,INFINITE);DWORD code=1;GetExitCodeProcess(process.hProcess,&code);CloseHandle(process.hProcess);if(job)CloseHandle(job);return (int)code;
}
