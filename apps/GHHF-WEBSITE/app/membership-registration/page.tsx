import {RegistrationForm} from '../../components/RegistrationForm';
export default async function Page({searchParams}:{searchParams:Promise<{lang?:string}>}){
 return <RegistrationForm agent={false} hindi={(await searchParams).lang==='hi'}/>;
}
