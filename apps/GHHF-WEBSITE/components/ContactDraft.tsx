'use client';

import type {FormEvent} from 'react';

export function ContactDraft({recipient}:{recipient:string}){
 function draft(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const data=new FormData(event.currentTarget);
  const subject=String(data.get('subject')??'').trim();
  const message=String(data.get('message')??'').trim();
  if(subject&&message)window.location.href='mailto:'+recipient+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);
 }
 return <form className="r5-enquiry" onSubmit={draft}>
  <label>Subject<input name="subject" required maxLength={100}/></label>
  <label>Message<textarea name="message" required maxLength={1000} rows={4}/></label>
  <button type="submit" className="hope-button forest">Open email draft</button>
  <p>Your email app opens a draft for you to review and send.</p>
 </form>;
}
