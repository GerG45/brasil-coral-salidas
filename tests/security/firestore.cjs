const {test,after,before}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,getDocs,collection,deleteDoc,serverTimestamp,updateDoc}=require('firebase/firestore');
let env;const claims=email=>({email,email_verified:true});
const mark=(uid,value=true)=>({boarded:value,updatedBy:uid,updatedAt:serverTimestamp()});
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-coral-access',firestore:{host:'127.0.0.1',port:8080,rules:fs.readFileSync('firestore.rules','utf8')}});await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();for(const id of ['a','b'])await setDoc(doc(db,'coral_trips',id),{payload:'{}',revision:1,passengerIds:['p1','p2']});for(const [email,grant]of [['boarding@example.com',{boarding:true,documents:false}],['docs@example.com',{boarding:false,documents:true}]])await setDoc(doc(db,'coral_access',email),{enabled:true,grants:{a:grant}});});});
after(async()=>env?.cleanup());
test('Anónimo y correo desconocido no leen salidas',async()=>{for(const db of [env.unauthenticatedContext().firestore(),env.authenticatedContext('unknown',claims('unknown@example.com')).firestore()])await assertFails(getDoc(doc(db,'coral_trips','a')));});
test('Coordinador lee solo su salida; ni consulta general ni otro correo',async()=>{const db=env.authenticatedContext('board',claims('boarding@example.com')).firestore();await assertSucceeds(getDoc(doc(db,'coral_trips','a')));await assertFails(getDoc(doc(db,'coral_trips','b')));await assertFails(getDocs(collection(db,'coral_trips')));await assertSucceeds(getDoc(doc(db,'coral_access','boarding@example.com')));await assertFails(getDoc(doc(db,'coral_access','docs@example.com')));});
test('Tomar lista permite ingreso y corrección pero no otras modificaciones',async()=>{const db=env.authenticatedContext('board',claims('boarding@example.com')).firestore();await assertSucceeds(setDoc(doc(db,'coral_trips/a/boarding/p1'),mark('board')));await assertSucceeds(setDoc(doc(db,'coral_trips/a/boarding/p1'),mark('board',false)));await assertFails(setDoc(doc(db,'coral_trips/b/boarding/p1'),mark('board')));await assertFails(setDoc(doc(db,'coral_trips/a/boarding/falso'),mark('board')));await assertFails(setDoc(doc(db,'coral_trips/a/boarding/p1'),{...mark('board'),firstName:'Cambio'}));await assertFails(setDoc(doc(db,'coral_trips/a/boarding/p1'),mark('otra-cuenta')));await assertFails(setDoc(doc(db,'coral_trips/a/boarding/p1'),mark('board','true')));await assertFails(updateDoc(doc(db,'coral_trips','a'),{payload:'alterado'}));await assertFails(deleteDoc(doc(db,'coral_trips','a')));await assertFails(setDoc(doc(db,'coral_access','boarding@example.com'),{enabled:true,grants:{b:{boarding:true,documents:true}}}));});
test('Solo Documentos permite lectura pero no check',async()=>{const db=env.authenticatedContext('docs',claims('docs@example.com')).firestore();await assertSucceeds(getDoc(doc(db,'coral_trips','a')));await assertFails(setDoc(doc(db,'coral_trips/a/boarding/p2'),mark('docs')));});
test('Administrador gestiona permisos; revocación bloquea lectura y escritura',async()=>{const admin=env.authenticatedContext('admin',claims('german.lozano45@gmail.com')).firestore();await assertSucceeds(getDocs(collection(admin,'coral_trips')));await assertSucceeds(setDoc(doc(admin,'coral_access','revoked@example.com'),{enabled:true,grants:{a:{boarding:true,documents:true}},updatedBy:'admin',updatedAt:serverTimestamp()}));const other=env.authenticatedContext('revoked',claims('revoked@example.com')).firestore();await assertSucceeds(getDoc(doc(other,'coral_trips','a')));await assertSucceeds(deleteDoc(doc(admin,'coral_access','revoked@example.com')));await assertFails(getDoc(doc(other,'coral_trips','a')));await assertFails(setDoc(doc(other,'coral_trips/a/boarding/p2'),mark('revoked')));});
test('Correo no verificado y permiso desactivado quedan bloqueados',async()=>{const db=env.authenticatedContext('bad',{email:'boarding@example.com',email_verified:false}).firestore();await assertFails(getDoc(doc(db,'coral_trips','a')));});
test('Ventas quedan reservadas a administradores y requieren la revisión siguiente',async()=>{
 const admin=env.authenticatedContext('admin',claims('german.lozano45@gmail.com')).firestore();
 const ref=doc(admin,'coral_sales','sale-a');
 const record={payload:'{}',revision:1,updatedBy:'admin',updatedAt:serverTimestamp()};
 await assertSucceeds(setDoc(ref,record));
 await assertSucceeds(getDoc(ref));
 await assertFails(setDoc(ref,record));
 await assertSucceeds(setDoc(ref,{...record,revision:2}));
 for(const [uid,email] of [['isis','isislarrocca@gmail.com'],['andres','marinoandres39@gmail.com']]){
  const db=env.authenticatedContext(uid,claims(email)).firestore();
  for(const name of ['coral_trips','coral_sales','coral_access'])await assertSucceeds(getDocs(collection(db,name)));
  await assertSucceeds(setDoc(doc(db,'coral_sales','sale-'+uid),{...record,updatedBy:uid}));
 }
 for(const context of [env.unauthenticatedContext(),env.authenticatedContext('board',claims('boarding@example.com')),env.authenticatedContext('docs',claims('docs@example.com'))]){
  const db=context.firestore();
  await assertFails(getDoc(doc(db,'coral_sales','sale-a')));
  await assertFails(getDocs(collection(db,'coral_sales')));
  await assertFails(setDoc(doc(db,'coral_sales','sale-b'),record));
 }
});

test('La caja exige administrador verificado y rechaza escrituras en conflicto y borrados',async()=>{
 const context=(uid,email)=>env.authenticatedContext(uid,claims(email)).firestore();
 const admin=context('admin','german.lozano45@gmail.com');
 const ref=doc(admin,'coral_cash','cash-a');
 const record={payload:'{}',revision:1,updatedBy:'admin',updatedAt:serverTimestamp()};
 await assertFails(setDoc(ref,{...record,revision:2}));
 await assertFails(setDoc(ref,{...record,updatedBy:'otro'}));
 await assertFails(setDoc(ref,{...record,updatedAt:new Date(2000,0,1)}));
 await assertFails(setDoc(ref,{...record,extra:true}));
 await assertFails(setDoc(doc(admin,'coral_cash','mal id'),record));
 await assertSucceeds(setDoc(ref,record));
 await assertFails(setDoc(ref,record));
 await assertFails(setDoc(ref,{...record,revision:3}));
 await assertSucceeds(setDoc(ref,{...record,revision:2}));
 await assertFails(deleteDoc(ref));
 for(const [uid,email] of [['isis','isislarrocca@gmail.com'],['andres','marinoandres39@gmail.com']]){
  const db=context(uid,email);
  await assertSucceeds(getDocs(collection(db,'coral_cash')));
  await assertSucceeds(setDoc(doc(db,'coral_cash','cash-'+uid),{...record,updatedBy:uid}));
 }
 for(const [uid,db] of [
  ['anon',env.unauthenticatedContext().firestore()],
  ['unverified',env.authenticatedContext('unverified',{email:'german.lozano45@gmail.com',email_verified:false}).firestore()],
  ['board',context('board','boarding@example.com')],['docs',context('docs','docs@example.com')]
 ]){
  const entry=doc(db,'coral_cash','cash-a');
  await assertFails(getDoc(entry));
  await assertFails(getDocs(collection(db,'coral_cash')));
  await assertFails(setDoc(doc(db,'coral_cash','cash-b'),{...record,updatedBy:uid}));
  await assertFails(setDoc(entry,{...record,updatedBy:uid,revision:3}));
  await assertFails(deleteDoc(entry));
 }
 assert.equal((await assertSucceeds(getDoc(ref))).data().revision,2);
});

test('Ventas admite fichas ampliadas y la caja limita cada registro a 10000 bytes UTF-8',async()=>{
 const admin=env.authenticatedContext('admin',claims('german.lozano45@gmail.com')).firestore();
 for(const [collectionName,maxBytes] of [['coral_cash',10000],['coral_sales',600000]]){
  const ref=doc(admin,collectionName,'record-size');
  const payload='á'.repeat(maxBytes/2);
  const record={payload,revision:1,updatedBy:'admin',updatedAt:serverTimestamp()};
  await assertSucceeds(setDoc(ref,record));
  await assertFails(setDoc(ref,{...record,payload:payload+'a',revision:2}));
 }
});
