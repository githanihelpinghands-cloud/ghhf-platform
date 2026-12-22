import officialLogo from "../../branding/GHHF_OFFICIAL_LOGO.png";

export {officialLogo};

export default function FoundationLogo({size = 36}: {size?:number}) {
  return <img src={officialLogo} alt="Githanii Helping Hands Foundation"
    width={size} height={size} style={{objectFit:"contain",background:"#fff",borderRadius:"14%",flexShrink:0}}/>;
}
