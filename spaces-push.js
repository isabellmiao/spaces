// Data-only messages carry opaque references. Resolve reminder titles on this device.
const scope=new URL(self.registration.scope);
const binding=new URL('spaces-device-binding',scope).href;
const cacheName='spaces-push-'+scope.pathname;
const validKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function bound(device){
  const record=await (await caches.open(cacheName)).match(binding);
  return validKey(device)&&record&&await record.text()===device;
}
async function reminderLabel(device,task){
  try{
    const response=await (await caches.open(cacheName)).match(new URL('spaces-reminder-labels',scope).href);
    if(!response)return;
    const record=await response.json();
    if(record.device===device)return record.labels?.[task];
  }catch{/* A missing browser cache must not prevent the notification. */}
}
async function showSpacesPush(data){
  if(data?.kind!=='spaces-v1'||!validKey(data.tag)||!await bound(data.device))return;
  const test=data.test==='1';
  if(!test&&!validKey(data.task))return;
  const minutes=Number(data.minutes);
  if(!Number.isSafeInteger(minutes)||minutes<0)return;
  const label=test?null:await reminderLabel(data.device,data.task);
  const title=typeof label?.title==='string'?label.title.replace(/\s+/g,' ').trim():'';
  let body='Due now';
  if(test)body='Chrome reminders are working on this device.';
  else if(minutes===0&&label?.fixedTimes?.some(at=>Math.abs(at-Date.now())<=600000)&&
          (!Number.isFinite(label.due)||Math.abs(label.due-Date.now())>600000))body='Scheduled reminder';
  else if(minutes>0){
    const [unit,size]=[['week',10080],['day',1440],['hour',60],['minute',1]].find(([,size])=>minutes%size===0);
    const n=minutes/size;
    body='Due in '+n+' '+unit+(n===1?'':'s');
    if(Number.isFinite(label?.due)&&Math.abs(label.due-minutes*60000-Date.now())<=600000){
      const time=new Date(label.due);
      body+=' · '+(time.getHours()%12||12)+':'+String(time.getMinutes()).padStart(2,'0')+(time.getHours()<12?' am':' pm');
    }
  }
  await self.registration.showNotification(test?'Spaces test':(title||'Spaces reminder'),{
    body,icon:new URL('icon-192.png',scope).href,tag:'spaces-'+data.tag,renotify:false,
    data:{device:data.device,task:test?'':data.task}
  });
}
self.addEventListener('push',event=>{
  let payload;
  try{payload=event.data?.json()}catch{return}
  event.waitUntil(showSpacesPush(payload?.data));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const {task,device}=event.notification.data||{};
    if(!await bound(device))return;
    const target=new URL(scope.href);
    if(validKey(task))target.hash='spaces-reminder-'+task;
    const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const page=pages.find(page=>{
      const url=new URL(page.url);
      return url.origin===scope.origin&&[scope.pathname,scope.pathname+'index.html'].includes(url.pathname);
    });
    if(page){
      await page.focus();
      if(validKey(task))page.postMessage({spacesTask:task});
    }else await self.clients.openWindow(target.href);
  })());
});
