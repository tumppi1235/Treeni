// No offline cache. Session cookies and training details stay out of notifications.
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Treeni',{
  body:'Avaa päivän harjoitus ja viikon tilanne.',tag:'treeni-morning',icon:'/treeni-192.png'
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil(self.clients.openWindow('/?aamu=1'));
});
