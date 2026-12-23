'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Lock, Mail, ArrowRight, ShieldCheck, AlertCircle, UserPlus, Phone, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { registerEmployee } from '@/lib/leads';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'https://yourstop-studio.onrender.com').replace(/\/+$/, '');

export default function AdminLoginPage() {
  const [role,setRole]=useState<'admin'|'employee'>('admin');
  const [mode,setMode]=useState<'login'|'register'>('login');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [fullName,setFullName]=useState('');
  const [mobileNumber,setMobileNumber]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [errorMsg,setErrorMsg]=useState('');
  const [successMsg,setSuccessMsg]=useState('');
  const [isSubmitting,setIsSubmitting]=useState(false);
  const [loginProgress,setLoginProgress]=useState('Authenticating...');
  const router=useRouter();

  const handleLogin=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(isSubmitting)return;
    setErrorMsg('');setSuccessMsg('');setLoginProgress('Authenticating...');setIsSubmitting(true);
    try{
      const normalizedEmail=email.trim().toLowerCase();
      const {data,error}=await supabase.auth.signInWithPassword({email:normalizedEmail,password});
      if(error||!data.user||!data.session){setErrorMsg('Invalid email or password.');return;}
      const endpoint=role==='admin'?'/api/admin/stats':'/api/leads/me';
      let response:Response|undefined;
      const deadline=Date.now()+90000;
      setLoginProgress('Connecting to server...');
      while(Date.now()<deadline){
        const controller=new AbortController();
        const timeout=window.setTimeout(()=>controller.abort(),Math.min(20000,Math.max(1,deadline-Date.now())));
        try{
          const attempt=await fetch(`${API_BASE_URL}${endpoint}`,{
            method:'GET',
            headers:{Authorization:`Bearer ${data.session.access_token}`,Accept:'application/json'},
            cache:'no-store',
            signal:controller.signal,
          });
          if(![408,429,500,502,503,504].includes(attempt.status)){
            response=attempt;break;
          }
        }catch{
          // Retry transient connectivity failures without repeating password authentication.
        }finally{window.clearTimeout(timeout);}
        setLoginProgress('Server is starting up. Please wait...');
        const remaining=deadline-Date.now();
        if(remaining>0)await new Promise<void>(resolve=>window.setTimeout(resolve,Math.min(2000,remaining)));
      }
      if(!response){
        await supabase.auth.signOut();
        setErrorMsg('The staff server is temporarily unavailable. Please try again shortly.');
        return;
      }
      if(!response.ok){
        let backendMessage='';
        try{const result=await response.json();backendMessage=result?.error||result?.message||'';}catch{}
        await supabase.auth.signOut();
        if(response.status===403&&role==='employee'){
          setErrorMsg('Your employee registration is still pending approval or your access is disabled.');
          return;
        }
        setErrorMsg(backendMessage||'This account is not authorized for the selected role.');
        return;
      }
      if(role==='employee'){
        const result=await response.json();
        if(result?.data?.role!=='employee'){
          await supabase.auth.signOut();setErrorMsg('Please choose the Administrator sign-in option.');return;
        }
      }
      router.replace(role==='admin'?'/admin/dashboard':'/admin/leads');
    }catch{
      await supabase.auth.signOut();
      setErrorMsg('Unable to sign in. Please try again.');
    }finally{setIsSubmitting(false);}
  };

  const handleRegister=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(isSubmitting)return;
    setErrorMsg('');setSuccessMsg('');
    if(password!==confirmPassword){setErrorMsg('Passwords do not match.');return;}
    if(password.length<12){setErrorMsg('Password must contain at least 12 characters.');return;}
    setIsSubmitting(true);
    try{
      await registerEmployee({
        full_name:fullName.trim(),
        email:email.trim().toLowerCase(),
        mobile_number:mobileNumber.trim(),
        password,
      });
      setSuccessMsg('Sent for Approval. You can sign in after the administrator approves your request.');
      setFullName('');setMobileNumber('');setPassword('');setConfirmPassword('');
    }catch(error){
      setErrorMsg(error instanceof Error?error.message:'Unable to submit registration request.');
    }finally{setIsSubmitting(false);}
  };

  const switchMode=(next:'login'|'register')=>{
    setMode(next);setErrorMsg('');setSuccessMsg('');
    if(next==='register')setRole('employee');
  };

  return <div className="min-h-screen bg-studio-black text-studio-white flex items-center justify-center p-4 relative overflow-hidden">
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-studio-orange/10 rounded-full blur-[140px] pointer-events-none"/>
    <div className="max-w-md w-full bg-studio-charcoal/90 backdrop-blur-2xl rounded-3xl p-8 border border-studio-border shadow-2xl relative z-10">
      <div className="text-center mb-7">
        <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-studio-black border border-studio-orange/40 p-2 mx-auto mb-4">
          <Image src="/logo.png" alt="YourStop Studio Logo" fill priority sizes="64px" className="object-contain"/>
        </div>
        <h1 className="text-2xl font-display font-bold text-white">{mode==='login'?'Staff Portal Sign In':'Register as an Employee'}</h1>
        <p className="text-xs text-studio-muted mt-1 font-mono">YourStop Studio Internal Management</p>
      </div>

      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-studio-black border border-white/10 mb-6">
        <button type="button" onClick={()=>switchMode('login')} className={`py-2.5 rounded-lg text-xs font-semibold ${mode==='login'?'bg-studio-orange text-white':'text-studio-muted hover:text-white'}`}>Sign In</button>
        <button type="button" onClick={()=>switchMode('register')} className={`py-2.5 rounded-lg text-xs font-semibold ${mode==='register'?'bg-studio-orange text-white':'text-studio-muted hover:text-white'}`}>Register as Employee</button>
      </div>

      {errorMsg&&<div role="alert" className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0"/><span>{errorMsg}</span></div>}
      {successMsg&&<div role="status" className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0"/><span>{successMsg}</span></div>}

      {mode==='login'?<form onSubmit={handleLogin} className="space-y-4">
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-studio-black border border-white/10" aria-label="Sign in as">
          {(['admin','employee'] as const).map(option=><button key={option} type="button" disabled={isSubmitting} aria-pressed={role===option} onClick={()=>{setRole(option);setErrorMsg('');}} className={`py-2.5 rounded-lg text-xs font-semibold transition-colors ${role===option?'bg-studio-orange text-white':'text-studio-muted hover:text-white'}`}>{option==='admin'?'Administrator':'Employee'}</button>)}
        </div>
        <Field icon="mail" label="Email Address"><input type="email" required autoComplete="email" placeholder="you@yourstopstudio.com" value={email} onChange={e=>setEmail(e.target.value)} disabled={isSubmitting} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white placeholder-studio-muted focus:border-studio-orange focus:outline-none"/></Field>
        <Field icon="lock" label="Password"><input type="password" required autoComplete="current-password" placeholder="••••••••" value={password} onChange={e=>setPassword(e.target.value)} disabled={isSubmitting} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white placeholder-studio-muted focus:border-studio-orange focus:outline-none"/></Field>
        <button type="submit" disabled={isSubmitting} className="w-full py-3.5 rounded-xl bg-studio-orange font-bold text-xs text-white shadow-glow hover:bg-orange-600 transition-colors flex items-center justify-center gap-2 mt-6 disabled:opacity-60">{isSubmitting?loginProgress:'Sign In to Dashboard'}{!isSubmitting&&<ArrowRight className="w-4 h-4"/>}</button>
      </form>:<form onSubmit={handleRegister} className="space-y-4">
        <Field icon="user" label="Full Name"><input required maxLength={150} value={fullName} onChange={e=>setFullName(e.target.value)} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white focus:border-studio-orange focus:outline-none"/></Field>
        <Field icon="mail" label="Email Address"><input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white focus:border-studio-orange focus:outline-none"/></Field>
        <Field icon="phone" label="Mobile Number"><input required maxLength={40} value={mobileNumber} onChange={e=>setMobileNumber(e.target.value)} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white focus:border-studio-orange focus:outline-none"/></Field>
        <Field icon="lock" label="Password"><input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white focus:border-studio-orange focus:outline-none"/></Field>
        <Field icon="lock" label="Confirm Password"><input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="w-full pl-10 pr-4 py-3 rounded-xl bg-studio-black border border-white/10 text-sm text-white focus:border-studio-orange focus:outline-none"/></Field>
        <p className="text-[11px] text-studio-muted">Your account stays locked until the administrator approves the request.</p>
        <button type="submit" disabled={isSubmitting} className="w-full py-3.5 rounded-xl bg-studio-orange font-bold text-xs text-white hover:bg-orange-600 flex items-center justify-center gap-2 disabled:opacity-60"><UserPlus className="w-4 h-4"/>{isSubmitting?'Submitting...':'Submit for Approval'}</button>
      </form>}

      <div className="mt-8 pt-6 border-t border-white/10 text-center flex items-center justify-center gap-2 text-[11px] text-studio-muted font-mono"><ShieldCheck className="w-3.5 h-3.5 text-studio-orange"/><span>Protected Area • Employee access requires approval</span></div>
    </div>
  </div>;
}

function Field({label,icon,children}:{label:string;icon:'mail'|'lock'|'user'|'phone';children:React.ReactNode}){
  const Icon=icon==='mail'?Mail:icon==='lock'?Lock:icon==='phone'?Phone:UserPlus;
  return <label className="block"><span className="block text-xs font-semibold text-studio-white mb-1.5">{label}</span><div className="relative"><Icon className="w-4 h-4 text-studio-muted absolute left-3.5 top-3.5 pointer-events-none"/>{children}</div></label>;
}
