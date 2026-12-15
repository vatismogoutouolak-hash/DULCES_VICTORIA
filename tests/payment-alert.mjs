import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {notifySale} from '../server/payment-alert.mjs';
const env={DV_WA_ENABLED:'true',DV_WA_TO:'237600000000',DV_WA_PHONE_ID:'123456',DV_WA_VERSION:'v23.0',DV_WA_TOKEN:'dummy'};
const calls=[];
const send=async(url,o)=>{calls.push(JSON.parse(o.body));return {ok:true,json:async()=>({messages:[{id:'mock'}]})}};
const check=(status,options=env,fn=send)=>notifySale({status},'chantilly',100,options,fn);
assert.equal(await check('duplicate'),'skipped');
assert.equal(await check('granted',{}),'skipped');
assert.equal(await check('granted',{...env,DV_WA_TO:'a,b'}),'invalid');
assert.equal(await check('granted',env,async()=>{throw Error()}),'failed');
assert.equal(await check('granted'),'accepted');
assert.equal(calls.length,1);
assert.equal(calls[0].to,env.DV_WA_TO);
assert.equal(calls[0].template.components[0].parameters[0].text,'100');
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const alerts=[],notifications=[];
const watch=runInNewContext(app.slice(app.indexOf('function receiptAlerts()'),app.indexOf('async function showReceipts'))+'receiptAlerts()',{
 toast:x=>alerts.push(x),Notification:class{static permission='granted';constructor(t,o){notifications.push(o.body)}}
});
const old={reference:'old'},sale={reference:'new',amount:'100'};
watch([old]);watch([sale,old]);watch([sale,old]);
assert.deepEqual(alerts,['Paiement confirmé · 100 FCFA']);
assert.deepEqual(notifications,alerts);
console.log('Simulated browser and WhatsApp alerts OK');
