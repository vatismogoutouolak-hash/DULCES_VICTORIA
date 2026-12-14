import {checkout,knownCourse} from '../server/gliiz.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  const course=req.query?.courseId;
  if(!knownCourse(course))return res.status(400).end();
  try{return res.status(200).json(await checkout(course,process.env,fetch));}
  catch{return res.status(503).json({error:'Paiement indisponible'});}
}
