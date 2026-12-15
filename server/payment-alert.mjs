// Server only. Configure one private recipient, never from checkout input.
// Approved fr template dv_paiement_confirme: "Dulces Victoria : paiement
// confirmé de {{1}} FCFA pour la formation {{2}}. Accès actif."
const labels={chantilly:'Chantilly','creme-au-beurre':'Crème au beurre','gateaux-en-pot':'Gâteaux en pot','buches-et-biscuits':'Bûches et biscuits'};
export async function notifySale(result,course,amount,env=process.env,send=fetch){
  if(!['granted','already_active'].includes(result?.status)||env.DV_WA_ENABLED!=='true')return 'skipped';
  const {DV_WA_TO:to,DV_WA_PHONE_ID:id,DV_WA_TOKEN:token,DV_WA_VERSION:v}=env;
  if(!/^2376\d{8}$/.test(to)||!/^\d{5,25}$/.test(id)||!token||!/^v\d+\.0$/.test(v)||
    !Object.hasOwn(labels,course)||!Number.isSafeInteger(amount)||amount<=0)return 'invalid';
  const parameters=[String(amount),labels[course]].map(text=>({type:'text',text}));
  try{
    const res=await send('https://graph.facebook.com/'+v+'/'+id+'/messages',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to,type:'template',template:{
        name:'dv_paiement_confirme',language:{code:'fr'},components:[{type:'body',parameters}]}})
    });
    if(res.ok&&(await res.json()).messages?.[0]?.id)return 'accepted';
  }catch{}
  return 'failed';
}
