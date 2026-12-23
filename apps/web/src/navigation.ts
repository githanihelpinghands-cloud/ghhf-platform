import {yojanaPages} from "./BenefitWorkspace";

export const websitePages = [
  "Website Command Center",
  "Homepage Management",
  "Page Management",
  "Slider Images",
  "About Us Posts",
  "President's Message",
  "Mission and Vision",
  "Objective List",
  "Our Work",
  "Projects List",
  "Our Solutions",
  "Management Team",
  "Our Team",
  "Photo Gallery",
  "Certifications",
  "Achievements / Awards",
  "Testimonial List",
  "News and Activities",
  "Company Profile",
  "Navigation and Footer",
  "Media Library",
  "Website Settings"
];

export const navigation = [
  {group: "Overview", pages: ["Overview"]},
  {group: "People Management", pages: ["Unverified Users","Verified Users","Members","KYC Documents","Identity Card Management"]},
  {group: "Agent Management", pages: ["Agent Management","Pending Agent Applications","Agent Level"]},
  {group: "Area Management", pages: ["Area Management"]},
  {group: "Employee Management", pages: ["Employee Management","Employee List","Employee Designations","Employee Report"]},
  {group: "Sub-Admin Management", pages: ["Sub-Admin Profile & Edit","Permission Control","Sub-Admin Permission History","Activity & Security"]},
  {group: "Collection Management", pages: ["All Collections","Approved Collections","Pending Collections","Rejected Collections","Collection Reports"]},
  {group: "Donation & Fundraising", pages: ["Donation Overview","Raise Donation Request","All Donation Requests","Pending Donation Requests","Approved Donation Requests","Rejected Donation Requests","Active Donation Campaigns","Completed Campaigns","Donations","Print Donation Slip","Donation Progress","Donation Reports"]},
  {group: "Broadcast Management", pages: ["Broadcast Overview","Broadcasts","Audience Management","Message Templates","Popup Management","Broadcast Schedule","Broadcast History","Broadcast Settings","Broadcast Provider Configuration"]},
  {group: "Financial Management", pages: ["Finance Dashboard","Donations & Collections","Agent Fund","Financial Activation","Financial Settings","Agent Withdrawal","Customer Withdrawal"]},
  {group: "Yojana Management", pages: [...yojanaPages.filter(page=>page!=="Yojana Settings"),"Yojana Donation","Yojana Settings"]},
  {group: "Claims Management", pages: ["Claim Overview","Death Claim","His Claim","Pending Claims","Approved Claims","Rejected Claims","Claim History"]},
  {group: "Events & Activities", pages: ["Upcoming Events","Seat Booked","Participant List","All Activity"]},
  {group: "Support & Complaints", pages: ["Complaints / Solutions","Contact List"]},
  {group: "Website & CMS", pages: websitePages},
  {group: "System Administration", pages: ["Permission Management","Permission History","Change Password","Backup Data","Settings"]}
];

export const slug=(name:string)=>
  name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/-$/,"");

export const subAdminPaths:Record<string,string>={
  "Sub-Admin Profile & Edit":"/admin/sub-admin/profile",
  "Permission Control":"/admin/sub-admin/permissions",
  "Sub-Admin Permission History":"/admin/sub-admin/permission-history",
  "Activity & Security":"/admin/sub-admin/security"
};

export const adminRoute=(name:string)=>subAdminPaths[name]??"/admin/"+slug(name);
