import React,{forwardRef,useId,useState} from 'react';
import {Eye,EyeOff} from 'lucide-react';

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>,'type'> {
  label:string;
  visible?:boolean;
  onVisibilityChange?:(visible:boolean)=>void;
}

export const PasswordInput=forwardRef<HTMLInputElement,Props>(function PasswordInput({label,visible,onVisibilityChange,id,...props},ref){
  const generatedId=useId();
  const [localVisible,setLocalVisible]=useState(false);
  const shown=visible??localVisible;
  const inputId=id||generatedId;
  const action=`${shown?'Ocultar':'Mostrar'} ${label.toLocaleLowerCase('pt-PT')}`;
  return <div className="password-control"><input {...props} id={inputId} ref={ref} type={shown?'text':'password'}/><button type="button" className="password-toggle" disabled={props.disabled} aria-label={action} title={action} aria-controls={inputId} aria-pressed={shown} onClick={()=>{
    if(visible===undefined)setLocalVisible(!shown);
    onVisibilityChange?.(!shown);
  }}>{shown?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}</button></div>;
});
