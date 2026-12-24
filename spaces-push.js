// Data-only FCM messages. This worker has no fetch handler, login credentials, or task cache.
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
async function showSpacesPush(data){
  if(data?.kind!=='spaces-v1'||!validKey(data.tag)||!await bound(data.device))return;
  const test=data.test==='1';
  if(!test&&!validKey(data.task))return;
  const minutes=Number(data.minutes);
  if(!Number.isSafeInteger(minutes)||minutes<0)return;
  let body='Your Spaces task is due now.';
  if(test)body='Chrome reminders are working on this device.';
  else if(minutes>0){
    const [unit,size]=[['week',10080],['day',1440],['hour',60],['minute',1]].find(([,size])=>minutes%size===0);
    const n=minutes/size;
    body='A task is due in '+n+' '+unit+(n===1?'':'s')+'.';
  }
  await self.registration.showNotification(test?'Spaces test':'Spaces reminder',{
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
