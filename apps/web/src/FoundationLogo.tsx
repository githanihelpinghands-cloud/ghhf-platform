import officialLogo from "./deployment-assets/foundation.png";

export {officialLogo};

export default function FoundationLogo({size = 36}: {size?:number}) {
  return <img src={officialLogo} alt="Githanii Helping Hands Foundation"
    width={size} height={size} style={{objectFit:"contain",background:"#fff",borderRadius:"14%",flexShrink:0}}/>;
}
