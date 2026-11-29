const {app,BrowserWindow,Tray,Menu,screen,ipcMain,shell,session,nativeImage,globalShortcut}=require('electron');
const {exec}=require('child_process'),path=require('path');
let win,tray,sndOn=true;
const URLS={youtube:'https://www.youtube.com',gmail:'https://mail.google.com',instagram:'https://www.instagram.com'};
// Double-click at the hand position (Windows). The overlay is click-through, so the click reaches the icon under the hand.
const clickScript=(x,y)=>`Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(int f,int a,int b,int c,int d);' -Name W -Namespace N; [N.W]::SetProcessDPIAware()|Out-Null; [N.W]::SetCursorPos(${x},${y})|Out-Null; 1..2|%{[N.W]::mouse_event(2,0,0,0,0);[N.W]::mouse_event(4,0,0,0,0);Start-Sleep -Milliseconds 90}`;
ipcMain.handle('act',(e,name,d)=>{
  if(URLS[name]){shell.openExternal(URLS[name]);return'Opened '+name}
  if(name==='click'){if(process.platform!=='win32')return'Hover-to-open works on Windows only';
    const dp=screen.getPrimaryDisplay(),s=dp.scaleFactor,x=Math.round((dp.bounds.x+d.x)*s),y=Math.round((dp.bounds.y+d.y)*s);
    exec('powershell -NoProfile -EncodedCommand '+Buffer.from(clickScript(x,y),'utf16le').toString('base64'));return'Opened what was under your hand'}
  return''});
app.whenReady().then(()=>{
  session.defaultSession.setPermissionRequestHandler((w,p,cb)=>cb(p==='media'));
  session.defaultSession.setPermissionCheckHandler(()=>true);
  const {x,y,width,height}=screen.getPrimaryDisplay().bounds;
  win=new BrowserWindow({x,y,width,height,transparent:true,frame:false,alwaysOnTop:true,focusable:false,skipTaskbar:true,hasShadow:false,resizable:false,
    webPreferences:{preload:path.join(__dirname,'preload.js'),backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});
  win.setAlwaysOnTop(true,'screen-saver');win.setIgnoreMouseEvents(true);win.loadFile('overlay.html');
  const send=(k,v)=>win.webContents.send('cfg',{[k]:v});
  tray=new Tray(nativeImage.createFromPath(path.join(__dirname,'icon.png')).resize({width:20}));tray.setToolTip('Microbots (Ctrl+Shift+Q to quit)');
  tray.setContextMenu(Menu.buildFromTemplate([...[1000,3000,6000,10000].map(n=>({label:n+' bots',click:()=>send('n',n)})),{type:'separator'},
    {label:'Sound on/off',click:()=>{sndOn=!sndOn;send('sound',sndOn)}},{type:'separator'},{label:'Quit',role:'quit'}]));
  globalShortcut.register('CommandOrControl+Shift+Q',()=>app.quit())});
app.on('window-all-closed',()=>app.quit());
