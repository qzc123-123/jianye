import type { DocumentData } from './model';

let database:Promise<IDBDatabase>|null=null;
const recoveryKey='jianye-reading-recovery';
// A small synchronous checkpoint excludes the book's large, unchanged image
// resources. IndexedDB transactions may be stopped by an immediate reload.
export function checkpointDocument(doc:DocumentData){try{localStorage.setItem(recoveryKey,JSON.stringify({id:doc.id,chapters:doc.book.chapters,reading:doc.reading,settings:doc.settings,history:doc.history,drawing:doc.drawing}));}catch{}}
export function recoverDocument(doc:DocumentData):DocumentData{try{const text=localStorage.getItem(recoveryKey);if(text){const r=JSON.parse(text);if(r.id===doc.id&&Array.isArray(r.chapters))return {...doc,book:{...doc.book,chapters:r.chapters},reading:r.reading,settings:r.settings,history:r.history,drawing:r.drawing};}}catch{}return doc;}
function open(){
  if(database)return database;
  const pending=new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open('jianye-application',1);req.onupgradeneeded=()=>req.result.createObjectStore('documents',{keyPath:'id'});req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();database=null;};resolve(db);};req.onerror=()=>reject(req.error);});
  database=pending;pending.catch(()=>{if(database===pending)database=null;});return pending;
}
export async function readDocument(id:string):Promise<DocumentData|undefined>{const db=await open();return new Promise((resolve,reject)=>{const req=db.transaction('documents').objectStore('documents').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
export async function writeDocument(doc:DocumentData){const db=await open();doc.updated=Date.now();let recovery:string|null=null;try{recovery=localStorage.getItem(recoveryKey);}catch{}return new Promise<void>((resolve,reject)=>{const tx=db.transaction('documents','readwrite');tx.objectStore('documents').put(doc);tx.oncomplete=()=>{try{localStorage.setItem('jianye-current-document',doc.id);}catch{}try{if(recovery&&localStorage.getItem(recoveryKey)===recovery&&JSON.parse(recovery).id===doc.id)localStorage.removeItem(recoveryKey);}catch{}resolve();};tx.onerror=tx.onabort=()=>reject(tx.error||new Error('本机保存未完成'));});}
export async function lastDocument(){
  let id:string|null=null;try{id=localStorage.getItem('jianye-current-document');}catch{}
  if(id){const saved=await readDocument(id);if(saved)return saved;}
  // The database remains usable when the small localStorage pointer is blocked.
  const db=await open();return new Promise<DocumentData|undefined>((resolve,reject)=>{let latest:DocumentData|undefined;const req=db.transaction('documents').objectStore('documents').openCursor();req.onsuccess=()=>{const c=req.result;if(!c){resolve(latest);return;}const d=c.value as DocumentData;if(!latest||d.updated>latest.updated)latest=d;c.continue();};req.onerror=()=>reject(req.error);});
}
