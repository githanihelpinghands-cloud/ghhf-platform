export const websiteCollectionByWorkspace: Record<string,string> = {
  "Homepage Management": "homepage",
  "Slider Images": "hero",
  "About Us Posts": "about",
  "President's Message": "president",
  "Mission and Vision": "mission",
  "Objective List": "objectives",
  "Our Work": "work",
  "Projects List": "projects",
  "Our Solutions": "solutions",
  "Management Team": "management",
  "Our Team": "team",
  "Photo Gallery": "gallery",
  "Certifications": "certifications",
  "Achievements / Awards": "achievements",
  "Testimonial List": "testimonials",
  "News and Activities": "news",
  "Company Profile": "company"
};

const cmsPages={
  "Testimonial List":{type:"TESTIMONIAL"},
  "About Us Posts":{type:"PAGE",section:"ABOUT_US"},
  "Objective List":{type:"PAGE",section:"OBJECTIVES"},
  "Projects List":{type:"PROJECT"},
  "Contact List":{type:"CONTACT"},
  "Company Profile":{type:"PAGE",section:"COMPANY_PROFILE"},
  "Certifications":{type:"CERTIFICATION"},
  "Photo Gallery":{type:"PAGE",section:"GALLERY"},
  "Achievements / Awards":{type:"ACHIEVEMENT"},
  "Slider Images":{type:"SLIDER"}
} satisfies Record<string,{type:string;section?:string}>;

export function namedWorkspace(name:string) {
  const cms: {type:string;section?:string}|undefined=cmsPages[name as keyof typeof cmsPages];
  if(cms)return cms;
  if(name==="Death Claim")return {type:"DEATH",section:undefined};
  return null;
}

export function workspaceClassification(name:string,payload:Record<string,unknown>) {
  const scope=namedWorkspace(name);
  if(!scope)return "match";
  if(scope.type==="DEATH"){
    const type=String(payload.claimType||payload.claim_type||"").toUpperCase();
    return !type?"unclassified":type===scope.type?"match":"other";
  }
  const type=String(payload.content_type||"").toUpperCase();
  if(!type)return "unclassified";
  if(type!==scope.type)return "other";
  if(!scope.section)return "match";
  return !payload.page_section?"unclassified":payload.page_section===scope.section?"match":"other";
}

export function assignWorkspaceClassification(name:string,payload:Record<string,unknown>) {
  const scope=namedWorkspace(name);
  if(!scope)return payload;
  if(scope.type==="DEATH")return {...payload,claimType:"DEATH",claim_type:"DEATH"};
  return {...payload,content_type:scope.type,...(scope.section?{page_section:scope.section}:{})};
}
