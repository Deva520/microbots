const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desk',{act:(n,d)=>ipcRenderer.invoke('act',n,d),onCfg:f=>ipcRenderer.on('cfg',(e,c)=>f(c))});
