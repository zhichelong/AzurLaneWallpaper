#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <wchar.h>
int WINAPI wWinMain(HINSTANCE a,HINSTANCE b,PWSTR unused,int show){
 wchar_t root[32768],app[32768],command[32768];GetModuleFileNameW(NULL,root,32768);wchar_t* end=wcsrchr(root,L'\\');if(!end)return 1;*end=0;
 swprintf(app,32768,L"%ls\\dependencies\\app\\AzurLaneWallpaper.exe",root);
 if(GetFileAttributesW(app)==INVALID_FILE_ATTRIBUTES){MessageBoxW(NULL,L"Missing dependencies/app/AzurLaneWallpaper.exe. Please extract the complete archive.\n请完整解压压缩包后再运行。",L"AzurLane Wallpaper",MB_ICONERROR);return 2;}
 wchar_t* args=GetCommandLineW();if(*args==L'\"'){args++;while(*args&&*args!=L'\"')args++;if(*args)args++;}else while(*args&&*args!=L' ')args++;while(*args==L' ')args++;
 if(wcslen(app)+wcslen(args)+5>=32768)return 3;swprintf(command,32768,L"\"%ls\" %ls",app,args);
 STARTUPINFOW startup={sizeof(startup)};PROCESS_INFORMATION process={0};HANDLE job=CreateJobObjectW(NULL,NULL);
 JOBOBJECT_EXTENDED_LIMIT_INFORMATION limit={0};limit.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE|JOB_OBJECT_LIMIT_BREAKAWAY_OK;if(job)SetInformationJobObject(job,JobObjectExtendedLimitInformation,&limit,sizeof(limit));
 if(!CreateProcessW(app,command,NULL,NULL,FALSE,CREATE_SUSPENDED,NULL,root,&startup,&process)){wchar_t msg[500];swprintf(msg,500,L"Unable to start the application (Windows error %lu).\n程序启动失败，请检查文件是否完整。",GetLastError());MessageBoxW(NULL,msg,L"AzurLane Wallpaper",MB_ICONERROR);if(job)CloseHandle(job);return 4;}
 if(job&&!AssignProcessToJobObject(job,process.hProcess)){CloseHandle(job);job=NULL;}ResumeThread(process.hThread);CloseHandle(process.hThread);WaitForSingleObject(process.hProcess,INFINITE);DWORD code=1;GetExitCodeProcess(process.hProcess,&code);CloseHandle(process.hProcess);if(job)CloseHandle(job);return (int)code;
}
