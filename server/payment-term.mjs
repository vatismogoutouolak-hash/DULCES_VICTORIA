// Optional new-purchase access expiry. Existing rights are never rewritten.
// Keep disabled until production payment-worker Firestore rules explicitly
// permit new expiry timestamps.
function isoMillis(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return NaN;
  return Date.parse(value);
}
export function annualExpiry(completedAt,env=process.env){
  if(env.DV_ACCESS_TERM_MONTHS!=='12')return null;
  const start=isoMillis(env.DV_ACCESS_TERM_START_AT), paid=isoMillis(completedAt);
  if(!Number.isFinite(start)||!Number.isFinite(paid)||paid>Date.now()+300000)throw Error('invalid-payment-term-date');
  if(paid<start)return null;
  const d=new Date(paid),day=d.getUTCDate();
  d.setUTCDate(1);d.setUTCFullYear(d.getUTCFullYear()+1);
  const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,max));
  return d.getTime();
}
