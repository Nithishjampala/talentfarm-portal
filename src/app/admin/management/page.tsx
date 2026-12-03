"use client";
import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
export default function AdminManagementAccounts() {
  const router = useRouter();
  const [ready,setReady] = useState(false);
  const [name,setName] = useState(""); const [email,setEmail] = useState(""); const [password,setPassword] = useState("");
  const [message,setMessage] = useState(""); const [busy,setBusy] = useState(false);
  useEffect(()=>{ const unsub=onAuthStateChanged(auth,async user=>{if(!user){router.replace("/");return;} const token=await user.getIdTokenResult(true); if(token.claims.role!=="admin"){router.replace("/");return;} setReady(true);}); return ()=>unsub();},[router]);
  async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setBusy(true);setMessage("");try{const token=await auth.currentUser!.getIdToken();const res=await fetch("/api/admin/management",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({name,email,password})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Could not create account.");setMessage(data.message||"Management account created.");setName("");setEmail("");setPassword("");}catch(e:any){setMessage(e.message||"Account creation failed.");}finally{setBusy(false);}}
  if(!ready)return <main className="shell">Checking Admin access...</main>;
  return <main className="shell"><header className="top"><div><div className="brand">TalentFarm / Admin</div><p className="muted">Create an authorized Management account</p></div><button className="btn secondary" onClick={()=>router.push("/admin")}>Back to Admin</button></header><section className="card" style={{maxWidth:650}}><h1>Create Management Account</h1><p className="muted">Only Admin can create Management accounts. These accounts cannot be created from public registration.</p><form onSubmit={create}><label>Full name<input required value={name} onChange={e=>setName(e.target.value)} /></label><label>Email ID<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} /></label><label>Temporary password (minimum 10 characters)<input required minLength={10} type="password" value={password} onChange={e=>setPassword(e.target.value)} /></label><button className="btn" disabled={busy}>{busy?"Creating...":"Create Management Account"}</button></form>{message&&<p className={message.toLowerCase().includes("success")?"success":"error"}>{message}</p>}</section></main>;
}
