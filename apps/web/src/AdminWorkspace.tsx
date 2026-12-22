import {DraftPublicPreview} from './PublicImagePicker';
import {PublicImagePicker,imageSections} from "./PublicImagePicker";
import {MediaDrop,cmsTypes,primaryFields} from "./CmsQuick";
﻿import {CmsMediaLibraryList,readableMediaName} from "./CmsMediaLibraryList";
import CmsMediaManagement from "./CmsMediaManagement";
import {CmsDialog} from "./CmsDialog";
import {prepareCmsImage,type CmsImageCrop} from './cmsImage';
import {Link,useLocation} from "react-router-dom";
import {Overlay} from "./Overlay";
import {adminRoute,websitePages} from "./navigation";
import {assignWorkspaceClassification,namedWorkspace,websiteCollectionByWorkspace,workspaceClassification} from "./workspaceScope";
import {ClosurePolicies,useWorkspaceClosure,WorkspaceEvidence} from "./WorkspaceClosure";
import {printReport} from "./printReport";
import {useSyncExternalStore} from "react";
import {showQaFixtures,subscribeQaFixtures} from "./qaCampaignPresentation";
import {showFinancialRecord} from "./financialFixtureView";
import {exportFinanceRows,withdrawalScope,withdrawalType} from "./financeReporting";
import React, {useEffect, useMemo, useState} from "react";
import {
  Archive, Check, ChevronLeft, ChevronRight, Clock3, Eye, FilePlus2,
  History, LoaderCircle, Plus, RefreshCw, Search, Send, X
} from "lucide-react";

const BASE = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api/workspaces";
const API_BASE = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api";
const PAGE_SIZE = 12;

export type AdminWorkspaceModule =
  | "withdrawals"
  | "claims"
  | "benefits"
  | "his-claims"
  | "events"
  | "event-bookings"
  | "event-attendance"
  | "complaints"
  | "benefit-rules"
  | "broadcasts"
  | "broadcast-providers"
  | "cms"
  | "global-settings"
  | "user-permissions"
  | "activity";

type Row = Record<string, unknown> & {id?: string | number};
type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "number" | "date" | "datetime-local" | "url" | "textarea" | "select";
  required?: boolean;
  options?: string[];
  placeholder?: string;
};
type Config = {
  module: AdminWorkspaceModule;
  group: string;
  title: string;
  description: string;
  fields: Field[];
};
type WorkflowAction = "submit" | "approve" | "reject" | "publish" | "unpublish" | "resolve" | "archive" | "verify" | "cancel" | "reopen";

const schemas: Record<AdminWorkspaceModule, Omit<Config, "module">> = {
  withdrawals: {
    group: "FINANCE OPERATIONS",
    title: "Withdrawal requests",
    description: "Review and track member and agent payout requests. Records are loaded directly from the workspace API.",
    fields: [
      {name: "member_name", label: "Member or agent name", required: true},
      {name: "member_id", label: "Member or agent ID"},
      {name: "amount", label: "Requested amount (₹)", type: "number", required: true},
      {name: "payout_reference", label: "Payout reference"},
      {name: "reason", label: "Request notes", type: "textarea", required: true}
    ]
  },
  claims: {
    group: "CLAIMS REVIEW",
    title: "Claims",
    description: "Review claim submissions, supporting references, and financial details.",
    fields: [
      {name: "claim_type", label: "Claim type", type: "select", required: true, options: ["DEATH", "HIS", "OTHER"]},
      {name: "claimant_name", label: "Claimant name", required: true},
      {name: "member_id", label: "Member ID"},
      {name: "beneficiary_name", label: "Beneficiary name"},
      {name: "eligibility_reference", label: "Verified eligibility reference"},
      {name: "amount", label: "Claim amount (₹)", type: "number"},
      {name: "incident_date", label: "Incident date", type: "date"},
      {name: "document_reference", label: "Supporting document reference"},
      {name: "description", label: "Claim details", type: "textarea", required: true}
    ]
  },
  benefits: {
    group: "YOJANA CONTRIBUTIONS",
    title: "Yojana contributions",
    description: "Manage scheme contributions and their receipt references.",
    fields: [
      {name: "donor_name", label: "Contributor name", required: true},
      {name: "member_id", label: "Member ID"},
      {name: "scheme_name", label: "Yojana / scheme", required: true},
      {name: "contribution_amount", label: "Contribution amount (₹)", type: "number", required: true},
      {name: "contribution_date", label: "Contribution date", type: "date"},
      {name: "campaign_name", label: "Fundraising campaign"},
      {name: "campaign_goal", label: "Campaign target (₹)", type: "number"},
      {name: "beneficiary_eligibility", label: "Approved beneficiary eligibility reference"},
      {name: "allocation_reference", label: "Donation allocation reference"},
      {name: "receipt_reference", label: "Receipt reference"},
      {name: "notes", label: "Notes", type: "textarea"}
    ]
  },
  events: {
    group: "EVENT OPERATIONS",
    title: "Events and participants",
    description: "Coordinate event details, seat bookings, and participant records.",
    fields: [
      {name: "title", label: "Event or booking title", required: true},
      {name: "event_name", label: "Event name"},
      {name: "participant_name", label: "Participant name"},
      {name: "member_id", label: "Member ID"},
      {name: "starts_at", label: "Event date and time", type: "datetime-local"},
      {name: "venue", label: "Venue"},
      {name: "capacity", label: "Seats / capacity", type: "number"},
      {name: "booking_reference", label: "Booking reference"},
      {name: "description", label: "Event or booking notes", type: "textarea"}
    ]
  },
  complaints: {
    group: "SUPPORT OPERATIONS",
    title: "Complaints and resolutions",
    description: "Track support requests, prioritize follow-up, and record resolution notes.",
    fields: [
      {name: "subject", label: "Subject", required: true},
      {name: "requester_name", label: "Complainant name", required: true},
      {name: "contact", label: "Contact reference"},
      {name: "category", label: "Category", type: "select", options: ["SERVICE", "FINANCE", "EVENT", "OTHER"]},
      {name: "priority", label: "Priority", type: "select", options: ["LOW", "NORMAL", "HIGH", "URGENT"]},
      {name: "description", label: "Complaint details", type: "textarea", required: true},
      {name: "resolution", label: "Resolution notes", type: "textarea"},
      {name: "assignedTo", label: "Assign to eligible staff user UUID"}
    ]
  },
  cms: {
    group: "CONTENT MANAGEMENT",
    title: "Website content",
    description: "Edit and publish foundation website copy and media references.",
    fields: [
      {name: "title", label: "Content title", required: true},
      {name: "content_type", label: "Content type", type: "select", required: true, options: ["PAGE", "PROJECT", "TESTIMONIAL", "CONTACT", "CERTIFICATION", "ACHIEVEMENT", "SLIDER"]},
      {name: "summary", label: "Summary"},
      {name: "body", label: "Content", type: "textarea", required: true},
      {name: 'website_visibility', label: 'Public website visibility', type: 'select', options: ['INTERNAL','PUBLIC_WEBSITE']},
      {name: 'website_collection', label: 'Public website collection', type: 'select', options: ['management','team','projects','impact','gallery','news','achievements','certifications','testimonials','transparency','beti-yojana','shaadi-yojana','campaigns','events','contact','announcements','hero','homepage','work','about','president','mission','objectives','solutions','company','social','navigation','footer','seo']},
      {name: 'website_slug', label: 'Public website URL slug'},
      {name: 'website_title_hi', label: 'Approved Hindi title'},
      {name: 'website_summary_hi', label: 'Approved Hindi summary', type: 'textarea'},
      {name: 'website_featured', label: 'Feature on homepage', type: 'select', options: ['STANDARD','FEATURED']},
      {name: 'website_section_visibility', label: 'Homepage section visibility', type: 'select', options: ['VISIBLE','HIDDEN']},
      {name: 'website_cta', label: 'Public View More label'},
      {name: 'website_href', label: 'Public internal route'},
      {name: 'website_public_image_id', label: 'Approved public CMS image ID'},
      {name: 'website_image_alt', label: 'Public image description'},
      {name: 'website_public_pdf_id', label: 'Approved public certificate PDF'},
      {name: 'website_issuer', label: 'Verified certificate issuing authority'},
      {name: 'website_gallery_autoscroll', label: 'Gallery autoplay (homepage gallery settings)', type: 'select', options: ['OFF','ON']},
      {name: 'website_gallery_scroll_ms', label: 'Gallery interval in milliseconds (3000–20000)', type: 'number'},
      {name: 'website_location', label: 'Published location'},
      {name: 'website_status', label: 'Published status'},
      {name: 'website_date', label: 'Published date (YYYY-MM-DD)'},
      {name: 'website_metric', label: 'Verified impact figure', type: 'number'},
      {name: 'website_progress', label: 'Published campaign progress percent', type: 'number'},
      {name: "private_media_id", label: "Private uploaded media ID"},
      {name: "display_order", label: "Display order", type: "number"}
    ]
  },
  broadcasts: {
    group: "COMMUNICATIONS",
    title: "Broadcast records",
    description: "Prepare and track internal broadcast records. External delivery is disabled; no provider is contacted by this workspace.",
    fields: [
      {name: "title", label: "Broadcast title", required: true},
      {name: "audience", label: "Intended audience", required: true},
      {name: "audience_roles", label: "Target roles (comma-separated role codes)"},
      {name: "recipient_ids", label: "Individual or bulk recipient user IDs", type: "textarea"},
      {name: "template_name", label: "Message template"},
      {name: "channel", label: "Proposed channel", type: "select", options: ["NOTICE", "EMAIL", "SMS", "OTHER"]},
      {name: "scheduled_at", label: "Proposed schedule", type: "datetime-local"},
      {name: "message", label: "Message content", type: "textarea", required: true}
    ]
  },
  "his-claims": {
    group: "HIS BENEFIT CLAIMS",
    title: "HIS Claim",
    description: "Track centralized earned-benefit calculations and independent review. This is not medical insurance or an automatic payment.",
    fields: [
      {name: "claim_type", label: "Claim type", type: "select", required: true, options: ["HIS"]},
      {name: "claimant_name", label: "Claimant name", required: true},
      {name: "member_id", label: "Member ID"},
      {name: "calculation_reference", label: "Approved calculation rule reference"},
      {name: "description", label: "Claim details", type: "textarea", required: true}
    ]
  },
  "user-permissions": {
    group: "ACCESS ADMINISTRATION",
    title: "Permission records",
    description: "Maintain permission requests and administrative review history.",
    fields: [
      {name: "userId", label: "SUB_ADMIN or EMPLOYEE user UUID", required: true},
      {name: "permissionCode", label: "Permission code", required: true},
      {name: "action", label: "Action", type: "select", options: ["GRANT", "REVOKE"]},
      {name: "reason", label: "Reason / audit note", type: "textarea", required: true}
    ]
  },
  "global-settings": {
    group: "SYSTEM ADMINISTRATION",
    title: "System records",
    description: "Manage administrative settings and system-operation records.",
    fields: [
      {name: "category", label: "Category", type: "select", options: ["SETTING", "BACKUP RECORD", "PASSWORD REQUEST", "OTHER"]},
      {name: "setting_key", label: "Setting or request key", required: true},
      {name: "setting_value", label: "Value or reference"},
      {name: "description", label: "Description / audit note", type: "textarea", required: true}
    ]
  },
  "event-bookings": {
    group: "EVENT OPERATIONS",
    title: "Seat bookings",
    description: "Create a booking against a published event with server-side capacity checks.",
    fields: [
      {name:"eventId",label:"Published event ID",required:true},
      {name:"participant_name",label:"Participant name",required:true},
      {name:"member_id",label:"Member ID"},
      {name:"description",label:"Booking notes",type:"textarea"}
    ]
  },
  "event-attendance": {
    group: "EVENT OPERATIONS",
    title: "Participant attendance",
    description: "Record attendance for an approved booking.",
    fields: [
      {name:"bookingId",label:"Approved booking ID",required:true},
      {name:"participant_name",label:"Participant name",required:true},
      {name:"attendance_note",label:"Attendance note",type:"textarea"}
    ]
  },
  "benefit-rules": {
    group:"BENEFIT CONFIGURATION",
    title:"Benefit calculation rules",
    description:"ADMIN-managed rule configurations. Values and formulas require owner approval.",
    fields:[
      {name:"title",label:"Rule title",required:true},
      {name:"calculation_type",label:"Calculation type",type:"select",required:true,options:["FIXED","PERCENTAGE","TARGET","SLAB"]},
      {name:"rule_reference",label:"Approved formula reference",required:true},
      {name:"effective_from",label:"Effective from",type:"date"},
      {name:"description",label:"Approved calculation specification",type:"textarea",required:true}
    ]
  },
  "broadcast-providers": {
    group:"COMMUNICATIONS",
    title:"Broadcast provider settings",
    description:"Provider configuration is stored but external providers remain disabled.",
    fields:[
      {name:"provider_name",label:"Provider name",required:true},
      {name:"channel",label:"Channel",type:"select",options:["SMS","WHATSAPP","EMAIL"]},
      {name:"configuration_reference",label:"Secret-store reference only"},
      {name:"owner_approval_reference",label:"Owner approval reference"}
    ]
  },
  activity: {
    group:"SYSTEM AUDIT",
    title:"Activity log",
    description:"Read-only chronological audit events from the system database.",
    fields:[
      {name:"action",label:"Action"},
      {name:"entity_type",label:"Entity type"},
      {name:"entity_id",label:"Entity identifier"},
      {name:"created_at",label:"Created at"}
    ]
  }
};

function moduleFor(name: string): AdminWorkspaceModule {
  if(websitePages.includes(name))return "cms";
  const value = name.toLowerCase();
  if (value.includes("withdraw")) return "withdrawals";
  if (value.includes("his claim")) return "his-claims";
  if (value.includes("claim") || value.includes("death")) return "claims";
  if (value.includes("yojana")) return "benefits";
  if (value.includes("seat booked")) return "event-bookings";
  if (value.includes("participant")) return "event-attendance";
  if (value.includes("event")) return "events";
  if (value.includes("complaint") || value.includes("solution")) return "complaints";
  if (value.includes("provider")) return "broadcast-providers";
  if (value.includes("broadcast")) return "broadcasts";
  if (value.includes("permission")) return "user-permissions";
  if (value.includes("all activity")) return "activity";
  if (value.includes("change password") || value.includes("backup") || value.includes("setting")) return "global-settings";
  if (value.includes("cms") || value.includes("website") || value.includes("testimonial") ||
      value.includes("about us") || value.includes("objective") || value.includes("project") ||
      value.includes("contact") || value.includes("certification") || value.includes("achievement") ||
      value.includes("photo gallery") || value.includes("gallery") ||
      value.includes("slider") || value.includes("company profile")) return "cms";
  return "global-settings";
}

function readErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const body = data as Record<string, unknown>;
    if (typeof body.message === "string" && body.message.trim()) return body.message;
    if (typeof body.error === "string" && body.error.trim()) return body.error;
  }
  return fallback;
}

async function request(path: string, token: string, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(BASE + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? {Authorization: `Bearer ${token}`} : {}),
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    throw new Error(readErrorMessage(data, typeof data === "string" ? data : `Request failed (${response.status})`));
  }
  return data;
}

function unwrapRecord(value: unknown): Row | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const object = value as Record<string, unknown>;
  const record = object.row ?? object.data ?? object.record ?? value;
  return record && typeof record === "object" && !Array.isArray(record) ? record as Row : null;
}

function unwrapRows(value: unknown): Row[] {
  if (Array.isArray(value)) return value.filter((row): row is Row => !!row && typeof row === "object");
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    const rows = object.rows ?? object.history ?? object.data;
    if (Array.isArray(rows)) return rows.filter((row): row is Row => !!row && typeof row === "object");
  }
  return [];
}

function fieldValue(row: Row, field: Field): string {
  const payload = unwrapRecord(row.payload);
  const value = field.name === "assignedTo" ? row.assigned_to : row[field.name] ?? payload?.[field.name];
  if (value == null) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (field.type === "date" && typeof value === "string") return value.slice(0, 10);
  if (field.type === "datetime-local" && typeof value === "string") return value.slice(0, 16);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function displayValue(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function rowTitle(row: Row, index: number): string {
  const keys = ["title", "subject", "member_name", "claimant_name", "donor_name", "participant_name", "role_name", "setting_key"];
  const value = keys.map(key => row[key]).find(item => item != null && String(item).trim());
  return value == null ? `Record ${String(row.id ?? index + 1)}` : String(value);
}

function rowContext(row: Row): string {
  const keys = ["event_name", "claim_type", "scheme_name", "category", "content_type", "role_name", "member_id", "audience"];
  const value = keys.map(key => row[key]).find(item => item != null && String(item).trim());
  return value == null ? "—" : String(value);
}

function rowAmountOrDate(row: Row): string {
  const amountKey = ["amount", "contribution_amount"].find(key => row[key] != null);
  if (amountKey) return `₹ ${String(row[amountKey])}`;
  const date = row.starts_at ?? row.scheduled_at ?? row.created_at ?? row.updated_at;
  return date == null ? "—" : String(date).replace("T", " ").slice(0, 19);
}

function actionsFor(module: AdminWorkspaceModule, statusValue: unknown, closureAvailable: boolean): WorkflowAction[] {
  if (module === "activity") return [];
  const status = String(statusValue ?? "").toUpperCase();
  if (status === "ARCHIVED") return [];
  const actions: WorkflowAction[] = [];
  const pending = ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(status);
  const draft = ["", "DRAFT", "NEW"].includes(status);
  if (draft) actions.push("submit");
  if (pending && ["withdrawals", "claims", "his-claims", "benefits", "user-permissions", "global-settings",
      "event-bookings","event-attendance","events","cms","benefit-rules","broadcasts"].includes(module)) {
    actions.push("approve", "reject");
  }
  if (module === "complaints" && ["SUBMITTED", "APPROVED", "OPEN"].includes(status)) actions.push("resolve");
  if (closureAvailable&&module==="complaints"&&status==="RESOLVED") actions.push("reopen");
  if (closureAvailable&&module==="claims"&&status==="SUBMITTED") actions.unshift("verify");
  if (closureAvailable&&module==="events"&&["PUBLISHED","UNPUBLISHED"].includes(status)) actions.push("cancel");
  if ((module === "events" || module === "cms" || module==="benefit-rules") && ["APPROVED", "DRAFT", "UNPUBLISHED"].includes(status)) {
    actions.push("publish");
  }
  if ((module === "events" || module === "cms" || module==="benefit-rules") && status === "PUBLISHED") actions.push("unpublish");
  if (["DRAFT", "REJECTED", "RESOLVED", "UNPUBLISHED"].includes(status)) actions.push("archive");
  return [...new Set(actions)];
}

const actionLabels: Record<WorkflowAction, string> = {
  submit: "Submit",
  approve: "Approve",
  reject: "Reject",
  publish: "Publish",
  unpublish: "Unpublish",
  resolve: "Resolve",
  verify: "Verify claim",
  cancel: "Cancel event",
  reopen: "Reopen complaint",
  archive: "Archive"
};

function toPayload(fields: Field[], form: Record<string, string>): Row {
  const payload: Row = {};
  fields.forEach(field => {
    const value = form[field.name] ?? "";
    payload[field.name] = field.type === "number" ? (value === "" ? null : Number(value)) : value;
  });
  return payload;
}

export default function AdminWorkspace({
  name,
  token,
  module, initialStatus="ALL"
}: {
  initialStatus?: string;
  name: string;
  token: string;
  module?: AdminWorkspaceModule;
}) {
  const record = new URLSearchParams(useLocation().search).get("record");
  const activeModule = module || moduleFor(name);
  const scope=namedWorkspace(name);
  const isMediaLibrary=name==="Media Library";
  const collection=websiteCollectionByWorkspace[name];
  const collectionOptions=name==="Navigation and Footer"?["navigation","footer"]:name==="Website Settings"?["seo","social","contact"]:undefined;
  const closureAvailable=useWorkspaceClosure(token,["Settings","Death Claim"].includes(name)||["events","complaints","cms"].includes(activeModule));
  const config: Config = useMemo(() => ({
    ...schemas[activeModule],
    module: activeModule,
    title: name || schemas[activeModule].title,
    fields: namedWorkspace(name)?schemas[activeModule].fields.filter(field=>!["content_type","claim_type"].includes(field.name)):schemas[activeModule].fields
  }), [activeModule, name]);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState<"create" | "edit" | "detail" | "">("");
  const [selected, setSelected] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const withdrawal=withdrawalScope(name);
  const fixtureView=useSyncExternalStore(subscribeQaFixtures,showQaFixtures);
  const [unclassified,setUnclassified]=useState(0);
  const [backupRows,setBackupRows]=useState<Row[]>([]);
  const [backupBusy,setBackupBusy]=useState(false);
  const [passwordForm,setPasswordForm]=useState({current_password:"",new_password:""});
  const [mediaRows,setMediaRows]=useState<Row[]>([]);
  const [mediaFiles,setMediaFiles]=useState<File[]>([]);
  const [mediaSearch,setMediaSearch]=useState("");
  const [editingMedia,setEditingMedia]=useState<Row|null>(null);
  const [uploadDialog,setUploadDialog]=useState(false);
  const [publishingCms,setPublishingCms]=useState<Row|null>(null);
  const [mediaKind,setMediaKind]=useState("");
  const [pdfPreview,setPdfPreview]=useState("");
  useEffect(()=>()=>{if(pdfPreview)URL.revokeObjectURL(pdfPreview);},[pdfPreview]);
  const [crop,setCrop]=useState<CmsImageCrop|'unchanged'>('unchanged');
  const [keepOriginal,setKeepOriginal]=useState(true);
  const [preview,setPreview]=useState("");
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);

  useEffect(()=>{
    if(name!=="Backup Data")return;
    let active=true;
    fetch(`${API_BASE}/admin/backups`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(readErrorMessage(data,`Backup request failed (${response.status})`));
        if(active)setBackupRows(unwrapRows(data));
      })
      .catch(error=>{if(active)setError(error instanceof Error?error.message:"Unable to load backups.");});
    return ()=>{active=false;};
  },[name,token,refresh]);

  useEffect(()=>{
    if(activeModule!=="cms"||(!isMediaLibrary&&!mode))return;
    let active=true;
    fetch(`${BASE}/cms/media`,{headers:{Authorization:`Bearer ${token}`}})
      .then(async response=>{
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(readErrorMessage(data,`Media request failed (${response.status})`));
        if(active)setMediaRows(unwrapRows(data));
      })
      .catch(error=>{if(active)setError(error instanceof Error?error.message:"Unable to load CMS media.");});
    return ()=>{active=false;};
  },[activeModule,isMediaLibrary,mode,token,refresh]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      q: query,
      status
    });
    const load=async()=>{
      const endpoint="/"+encodeURIComponent(activeModule);
      if(!withdrawal&&!scope&&!collection&&!collectionOptions)return request(endpoint+"?"+params,token);
      const matches:Row[]=[];
      let unknown=0;
      for(let batch=1;active;batch++){
        params.set("page",String(batch));params.set("pageSize","100");
        const result=await request(endpoint+"?"+params,token) as {rows:Row[];total:number};
        for(const row of unwrapRows(result)){
          const payload=unwrapRecord(row.payload)??{};
          if(withdrawal){
            if(!showFinancialRecord("withdrawals",row.id,fixtureView))continue;
            const type=withdrawalType(payload);
            if(type===withdrawal)matches.push(row);
            if(!type)unknown++;
          }else{
            if(collectionOptions&&!collectionOptions.includes(String(payload.website_collection)))continue;
            if(collection&&!scope&&!payload.website_collection)continue;
            const classification=payload.website_collection&&collection ? (payload.website_collection===collection?"match":"other") : workspaceClassification(name,payload);
            if(classification==="match")matches.push(row);
            if(classification==="unclassified")unknown++;
          }
        }
        if(batch*100>=Number(result.total)||!result.rows.length)break;
      }
      if(active)setUnclassified(unknown);
      return {rows:matches.slice((page-1)*pageSize,page*pageSize),total:matches.length,page,pageSize};
    };
    load()
      .then(result => {
        if (!result || typeof result !== "object" || !Array.isArray((result as Record<string, unknown>).rows)) {
          throw new Error("Unexpected workspace response. Expected { rows, total, page, pageSize }.");
        }
        const data = result as {rows: Row[]; total?: number; page?: number; pageSize?: number};
        if (active) {
          setRows(data.rows);
          setTotal(Number(data.total) || 0);
          setPageSize(Number(data.pageSize) || PAGE_SIZE);
        }
      })
      .catch(e => {if (active) setError(e instanceof Error ? e.message : "Unable to load records.");})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [activeModule, token, page, pageSize, query, status, refresh, withdrawal, fixtureView, name]);

  useEffect(()=>{
    if(!withdrawal)return;
    setPage(1);
    if(!fixtureView&&selected&&!showFinancialRecord("withdrawals",selected.id,false)){setSelected(null);setDetail(null);setHistory([]);setMode("");}
  },[fixtureView,withdrawal]);

  async function loadDetail(id: string | number) {
    setDetailLoading(true);
    setError("");
    try {
      const encodedId = encodeURIComponent(String(id));
      const [recordResult, historyResult] = await Promise.all([
        request(`/${encodeURIComponent(activeModule)}/${encodedId}`, token),
        request(`/${encodeURIComponent(activeModule)}/${encodedId}/history`, token)
      ]);
      const record = unwrapRecord(recordResult);
      if (!record) throw new Error("Unexpected record detail response.");
      setDetail(record);
      setHistory(unwrapRows(historyResult));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load record details.");
      setDetail(null);
      setHistory([]);
    } finally {
      setDetailLoading(false);
    }
  }

  function openCreate() {
    setError("");
    setSuccess("");
    setSelected(null);
    setMediaFiles([]);
    const defaults=Object.fromEntries(config.fields.map(field => [field.name, field.type === "select" ? field.options?.[0] ?? "" : ""]));
    const defaultCollection=collection??collectionOptions?.[0];
    setForm(defaultCollection?{...defaults,website_collection:defaultCollection,website_visibility:"PUBLIC_WEBSITE",website_section_visibility:"VISIBLE"}:activeModule==="cms"?{...defaults,website_collection:""}:defaults);
    setMode("create");
  }

  function openEdit(row: Row) {
    if (row.id == null) {
      setError("This record has no ID and cannot be edited.");
      return;
    }
    setError("");
    setSuccess("");
    setSelected(row);
    setMediaFiles([]);
    const values=Object.fromEntries(config.fields.map(field => [field.name, fieldValue(row, field)]));
    if(activeModule==="cms"&&collection&&!values.website_collection)values.website_collection=collection;
    setForm(values);
    setMode("edit");
  }

  function openDetail(row: Row) {
    if (row.id == null) {
      setError("This record has no ID and cannot be opened.");
      return;
    }
    setSelected(row);
    setDetail(null);
    setHistory([]);
    setMode("detail");
    void loadDetail(row.id);
  }

  useEffect(() => {
    if (activeModule === "claims" && record && /^[0-9a-f-]{36}$/i.test(record)) openDetail({id:record});
  },[activeModule,record,token]);

  function closeDrawer() {
    if (busy) return;
    setMode("");
    setPdfPreview("");
    setSelected(null);
    setDetail(null);
    setHistory([]);
    setError("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const payloadData = assignWorkspaceClassification(name,{...((withdrawal||activeModule==="cms")&&mode==="edit"?unwrapRecord(selected?.payload):{}),...toPayload(config.fields, form)});
      if(activeModule==="cms"){
        if(!hasPicker&&!["gallery","certifications"].includes(section)&&section!==unwrapRecord(selected?.payload)?.website_collection){
          delete payloadData.website_public_image_id;
          delete payloadData.website_image_alt;
        }
        if(!scope&&(!payloadData.content_type||mode==="create"||section!==unwrapRecord(selected?.payload)?.website_collection))
          payloadData.content_type=cmsTypes[section]||"PAGE";
        if(!payloadData.website_slug&&mode==="create"&&section!=="homepage"){
          const base=(form.title||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,76).replace(/^-|-$/g,"");
          payloadData.website_slug=(base||section)+"-"+Date.now().toString(36);
        }
      }
      if(activeModule==="cms"&&!closureAvailable&&!payloadData.private_media_id)delete payloadData.private_media_id;
      if(withdrawal){
        payloadData.requestType=withdrawal;
        if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(String(payloadData.amount))||Number(payloadData.amount)<=0){
          throw new Error("Enter a positive withdrawal amount with up to two decimal places.");
        }
      }
      const assignedTo=activeModule==="complaints"?String(payloadData.assignedTo||"").trim():"";
      if(activeModule==="complaints")delete payloadData.assignedTo;
      const eventSchedule=activeModule==="events"
        ? {startsAt:payloadData.starts_at?new Date(String(payloadData.starts_at)).toISOString():null}
        : {};
      const titleValue = ["title","subject","setting_key","claimant_name","member_name","participant_name",
        "donor_name","provider_name","userId"].map(key=>payloadData[key])
        .find(value=>value != null && String(value).trim());
      const title = String(titleValue || `${config.title} record`).slice(0,200);
      if (mode === "create") {
        await request(`/${encodeURIComponent(activeModule)}`, token, {
          method: "POST",
          body: JSON.stringify({title,payload:payloadData,...eventSchedule})
        });
        setSuccess("Record created successfully.");
      } else if (mode === "edit" && selected?.id != null) {
        await request(`/${encodeURIComponent(activeModule)}/${encodeURIComponent(String(selected.id))}`, token, {
          method: "PATCH",
          body: JSON.stringify({title,payload:payloadData,...eventSchedule,...(assignedTo?{assignedTo}: {})})
        });
        setSuccess("Record updated successfully.");
      }
      setMode("");
      setSelected(null);
      setRefresh(value => value + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the record.");
    } finally {
      setBusy(false);
    }
  }

  async function runAction(row: Row, action: WorkflowAction) {
    if (row.id == null) {
      setError("This record has no ID; the workflow action cannot be performed.");
      return;
    }
    const id = row.id;
    const reason=["verify","reject","cancel","reopen"].includes(action)?window.prompt(actionLabels[action]+" reason","")?.trim():"";
    if(["verify","reject","cancel","reopen"].includes(action)&&!reason)return;
    if(action==="verify"&&!window.confirm("Confirm that you reviewed the private evidence and independently verified the beneficiary identity and approved eligibility criteria."))return;
    setBusyId(id);
    setError("");
    setSuccess("");
    try {
      await request(`/${encodeURIComponent(activeModule)}/${encodeURIComponent(String(id))}/${action}`, token, {
        method: "POST",
        body: JSON.stringify({reason:reason||undefined,...(action==="verify"?{beneficiary_confirmed:true,eligibility_confirmed:true}:{})})
      });
      setSuccess(`${actionLabels[action]} completed.`);
      setRefresh(value => value + 1);
      if (mode === "detail" && selected?.id === id) await loadDetail(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Unable to ${action} this record.`);
    } finally {
      setBusyId(null);
    }
  }

  const statusOptions = useMemo(() => {
    const values = new Set(["ALL", "DRAFT", "PENDING", "SUBMITTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "PUBLISHED", "UNPUBLISHED", "OPEN", "IN_PROGRESS", "RESOLVED", "ARCHIVED"]);
    rows.forEach(row => {
      if (row.status != null && String(row.status).trim()) values.add(String(row.status).toUpperCase());
    });
    return Array.from(values);
  }, [rows]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  async function createBackup() {
    setBackupBusy(true);setError("");setSuccess("");
    try {
      const response=await fetch(`${API_BASE}/admin/backups`,{
        method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
        body:"{}"
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(readErrorMessage(data,`Backup failed (${response.status})`));
      setSuccess(`Verified backup created: ${String(data.file_name||"backup")}`);
      setRefresh(value=>value+1);
    } catch(error) {
      setError(error instanceof Error?error.message:"Unable to create backup.");
    } finally {setBackupBusy(false);}
  }

  async function downloadBackup(id:string) {
    setBackupBusy(true);setError("");
    try {
      const response=await fetch(`${API_BASE}/admin/backups/${encodeURIComponent(id)}/download`,{
        headers:{Authorization:`Bearer ${token}`}
      });
      if(!response.ok) {
        const data=await response.json().catch(()=>({}));
        throw new Error(readErrorMessage(data,`Download failed (${response.status})`));
      }
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=url;
      const fileName=backupRows.find(row=>String(row.id)===id)?.file_name;
      anchor.download=typeof fileName==="string"?fileName:"ghhf-backup.dump";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch(error) {
      setError(error instanceof Error?error.message:"Unable to download backup.");
    } finally {setBackupBusy(false);}
  }

  async function uploadMedia() {
    if(!mediaFiles.length)return;
    setBusy(true);setError("");setSuccess("");
    try {
      async function saveMedia(file:File){
        const response=await fetch(`${BASE}/cms/media`,{
          method:"POST",
          headers:{Authorization:`Bearer ${token}`,"Content-Type":file.type,"X-File-Name":encodeURIComponent(file.name)},
          body:file
        });
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(readErrorMessage(data,`Upload failed (${response.status})`));
        return data;
      }
      let uploaded=0;
      for(const file of mediaFiles){
        const derivative=crop==='unchanged'||!file.type.startsWith("image/")?file:await prepareCmsImage(file,crop);
        if(derivative!==file&&keepOriginal)await saveMedia(file);
        const data=await saveMedia(derivative);
        uploaded++;
        setMediaFiles(mediaFiles.slice(uploaded));
        setRefresh(value=>value+1);
        if(mode==="create"||mode==="edit")setForm(current=>({...current,private_media_id:String(data.id)}));
      }
      setSuccess(`${uploaded} media file(s) uploaded to the private library.`);
      setUploadDialog(false);
      setRefresh(value=>value+1);
    } catch(error) {
      setError(error instanceof Error?error.message:"Unable to upload media.");
    } finally {setBusy(false);}
  }

  async function saveMediaDetails(event:React.FormEvent<HTMLFormElement>,archive:boolean){
    event.preventDefault();
    if(!editingMedia||!event.currentTarget.reportValidity())return;
    const values=Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);setError("");setSuccess("");
    try{
      await request(`/cms/media/${encodeURIComponent(String(editingMedia.id))}`,token,{method:"PATCH",body:JSON.stringify({...values,archive})});
      setEditingMedia(null);setRefresh(value=>value+1);
      setSuccess(archive?"Media archived. The original file is retained.":"Media details saved.");
    }catch(error){setError(error instanceof Error?error.message:"Unable to update media.");}
    finally{setBusy(false);}
  }

  async function downloadMedia(id:string,showPreview=false) {
    try {
      const response=await fetch(`${BASE}/cms/media/${encodeURIComponent(id)}/file`,{
        headers:{Authorization:`Bearer ${token}`}
      });
      if(!response.ok) {
        const data=await response.json().catch(()=>({}));
        throw new Error(readErrorMessage(data,`Download failed (${response.status})`));
      }
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      if(showPreview&&blob.type.startsWith("image/")){setPdfPreview("");setPreview(url);return;}
      if(showPreview&&blob.type==="application/pdf"){setPreview("");setPdfPreview(url);return;}
      const anchor=document.createElement("a");
      anchor.href=url;
      const fileName=mediaRows.find(row=>String(row.id)===id)?.original_name;
      anchor.download=typeof fileName==="string"?readableMediaName(fileName):"cms-file";
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(error) {
      setError(error instanceof Error?error.message:"Unable to download media.");
    }
  }

  async function changePassword(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");setSuccess("");
    try {
      const response=await fetch(`${API_BASE}/auth/change-password`,{
        method:"POST",
        headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},
        body:JSON.stringify(passwordForm)
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(readErrorMessage(data,`Password change failed (${response.status})`));
      setPasswordForm({current_password:"",new_password:""});
      setSuccess(`${data.message} Re-authenticate if your session expires.`);
    } catch(error) {
      setError(error instanceof Error?error.message:"Unable to change password.");
    } finally {setBusy(false);}
  }

  if(name==="Change Password") return <section className="panel m05 admin-workspace">
    <header className="panel-header"><div><span className="eyebrow muted">ACCOUNT SECURITY</span><h2>Change password</h2><p>Use your current password and a strong replacement.</p></div></header>
    {error&&<div className="error" role="alert">{error}</div>}
    {success&&<div className="m05-success" role="status">{success}</div>}
    <form className="m05-drawer" onSubmit={changePassword}>
      <label>Current password<input type="password" autoComplete="current-password" required value={passwordForm.current_password} onChange={e=>setPasswordForm({...passwordForm,current_password:e.target.value})}/></label>
      <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={passwordForm.new_password} onChange={e=>setPasswordForm({...passwordForm,new_password:e.target.value})}/></label>
      <button className="primary" disabled={busy}>{busy?"Updating...":"Change password"}</button>
    </form>
  </section>;

  const section=form.website_collection||collection||"";
  const hasPicker=activeModule==="cms"&&(imageSections.has(section)||(section==="homepage"&&form.website_slug==="president"));
  const essential=(f:Field)=>f.required||["summary","website_public_image_id",...(hasPicker?["website_image_alt"]:[]),...(primaryFields[section]??[])].includes(f.name);
  const visibleFields=config.fields.filter(f=>!["website_collection","content_type"].includes(f.name)
    && (hasPicker||["gallery","certifications"].includes(section)||!["website_public_image_id","website_image_alt"].includes(f.name))
    && (!f.name.startsWith("website_gallery_")||["homepage","gallery"].includes(section))
    && (!["website_public_pdf_id","website_issuer"].includes(f.name)||section==="certifications"));
  const renderField=(field:Field)=>hasPicker&&field.name==="website_public_image_id"?
    <PublicImagePicker key={section+":"+String(selected?.id??mode)} base={BASE} token={token} rows={mediaRows} busy={busy}
      value={form.website_public_image_id||""} alt={form.website_image_alt||""}
      pending={setBusy} update={setMediaRows}
      choose={id=>setForm(current=>({...current,website_public_image_id:id}))}/>:
    <label key={field.name}>
            {activeModule==="cms"&&field.name==="website_public_image_id"?"Public image":field.label}
            {["private_media_id","website_public_image_id","website_public_pdf_id"].includes(field.name) ?
              <select value={form[field.name]??""} onChange={event=>setForm({...form,[field.name]:event.target.value})}>
                <option value="">{field.name==="website_public_pdf_id"?"No PDF":"No image"}</option>
                {mediaRows.filter(file=>!file.archived_at&&(field.name==="private_media_id"||file.visibility!=="PRIVATE")).filter(file=>field.name==="website_public_pdf_id"?file.mime_type==="application/pdf":String(file.mime_type).startsWith("image/")||String(file.id)===form[field.name]).map(file=>
                  <option key={String(file.id)} value={String(file.id)}>{readableMediaName(file.original_name)}</option>)}
                {!!form[field.name]&&!mediaRows.some(file=>String(file.id)===form[field.name])&&<option value={form[field.name]}>Current image</option>}
              </select> :
              field.type === "textarea" ?
              <textarea required={field.required} value={form[field.name] ?? ""} placeholder={field.placeholder}
                onChange={e => setForm(current => ({...current, [field.name]: e.target.value}))}/> :
              field.type === "select" ?
                <select required={field.required} value={form[field.name] ?? ""}
                  onChange={e => setForm(current => ({...current, [field.name]: e.target.value}))}>
                  {(field.options || []).map(option => <option key={option} value={option}>{option.replace(/_/g, " ")}</option>)}
                </select> :
                <input type={field.type || "text"} required={field.required} min={field.type === "number" ? 0 : undefined}
                  step={field.type === "number" ? "any" : undefined} value={form[field.name] ?? ""}
                  placeholder={field.placeholder}
                  onChange={e => setForm(current => ({...current, [field.name]: e.target.value}))}/>
            }
          </label>;
  if(name==="Slider Images") return <CmsMediaManagement key={name} kind="hero" token={token}/>;
  if(name==="Backup Data") return <section className="panel m05 admin-workspace">
    <header className="panel-header"><div><span className="eyebrow muted">SYSTEM ADMINISTRATION</span><h2>Backup data</h2><p>Verified private custom-format PostgreSQL backups.</p></div>
      <button className="primary" disabled={backupBusy} onClick={()=>void createBackup()}>{backupBusy?"Working...":"Create verified backup"}</button>
    </header>
    {error&&<div className="error" role="alert">{error}</div>}{success&&<div className="m05-success" role="status">{success}</div>}
    <div className="m05-table-wrap"><table className="m05-table"><thead><tr><th>File</th><th>Status</th><th>Size</th><th>Created</th><th>Download</th></tr></thead>
      <tbody>{backupRows.length?backupRows.map(row=><tr key={String(row.id)}><td>{String(row.file_name)}</td><td>{String(row.status)}</td><td>{String(row.size_bytes)} bytes</td><td>{String(row.created_at)}</td><td><button className="secondary" disabled={backupBusy} onClick={()=>void downloadBackup(String(row.id))}>Download</button></td></tr>):<tr><td colSpan={5}>No verified backups yet</td></tr>}</tbody></table></div>
  </section>;

  return <section className="panel m05 admin-workspace">
    <header className="panel-header">
      <div>
        <span className="eyebrow muted">{config.group}</span>
        <h2>{activeModule==="cms"?name:config.title}</h2>
        <p>{config.description}</p>
      </div>
      {activeModule !== "activity" && name!=="Media Library" && <button className="primary" type="button" onClick={openCreate}>
        <Plus size={17}/> Create record
      </button>}
    </header>

    {name==="Settings"&&closureAvailable&&<ClosurePolicies token={token}/>}
    {activeModule === "broadcasts" && <div className="admin-safety-note" role="note">
      External delivery is disabled. This workspace only stores and reviews broadcast records; it never contacts email, SMS, push, or other delivery providers.
    </div>}
    {name==="Website Command Center"&&<>
      <nav className="cms-destination-grid" aria-label="Website management destinations">
        {websitePages.slice(1).map(page=><Link key={page} to={adminRoute(page)}>{page}</Link>)}
      </nav>
      <details className="cms-context-help"><summary>Publishing help</summary>
        <p>Choose Public Website visibility, a collection, and a URL slug. Save and review the draft before publishing. Unpublish before editing an entry. Private media stays in the authenticated workspace.</p>
      </details>
    </>}
    {isMediaLibrary&&<section className="admin-safety-note" aria-label="Media Library controls">
      <button className="secondary" type="button" onClick={()=>{setError("");setMediaFiles([]);setUploadDialog(true);}}>Upload media</button>
      {uploadDialog&&<CmsDialog title="Upload CMS media" busy={busy} error={error}
        onClose={()=>{setUploadDialog(false);setError("");setMediaFiles([]);}}
        onSubmit={event=>{event.preventDefault();void uploadMedia();}}
        actions={<><button className="secondary" type="button" disabled={busy} onClick={()=>{setUploadDialog(false);setError("");setMediaFiles([]);}}>Cancel</button>
          <button className="primary" type="submit" disabled={!mediaFiles.length||busy}>{busy?"Uploading...":"Upload securely"}</button></>}>
        <MediaDrop files={mediaFiles} choose={setMediaFiles} multiple pdf><input aria-label="Select CMS image or PDF" type="file" multiple={name==="Media Library"} accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={event=>setMediaFiles(Array.from(event.target.files??[]))}/></MediaDrop>
        <label>Image processing<select value={crop} onChange={event=>setCrop(event.target.value as CmsImageCrop|'unchanged')}>
          <option value="unchanged">Keep original file</option><option value="original">Compress without cropping</option>
          <option value="wide">Centre crop 16:9</option><option value="square">Centre crop 1:1</option><option value="portrait">Centre crop 4:5</option>
        </select></label>
        {crop!=='unchanged'&&<label><input type="checkbox" checked={keepOriginal} onChange={event=>setKeepOriginal(event.target.checked)}/> Also keep the private original</label>}
      </CmsDialog>}
      {name==="Media Library"&&<div className="m05-form-actions">
        <input aria-label="Search media" value={mediaSearch} onChange={event=>setMediaSearch(event.target.value)} placeholder="Search media"/>
        <select aria-label="Media type" value={mediaKind} onChange={event=>setMediaKind(event.target.value)}><option value="">All files</option><option value="image/">Images</option><option value="application/pdf">PDF documents</option></select>
      </div>}
      <CmsMediaLibraryList endpoint={BASE+"/cms/media"} token={token}
        files={mediaRows.filter(file=>[file.title,file.original_name,file.category].some(value=>typeof value==="string"&&readableMediaName(value).toLowerCase().includes(mediaSearch.trim().toLowerCase()))&&String(file.mime_type).startsWith(mediaKind))}
        onPreview={file=>void downloadMedia(String(file.id),true)}
        onDownload={file=>void downloadMedia(String(file.id))}
        onEdit={file=>{setError("");setEditingMedia(file);}}/>
      {editingMedia&&<CmsDialog title="Edit media details" busy={busy} error={error}
        onClose={()=>{setEditingMedia(null);setError("");}}
        onSubmit={event=>void saveMediaDetails(event,(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="archive")}
        actions={<>
          <button type="button" className="secondary" disabled={busy} onClick={()=>{setEditingMedia(null);setError("");}}>Cancel</button>
          <button type="submit" value="archive" className="secondary" disabled={busy}>Archive media</button>
          <button type="submit" className="primary" disabled={busy}>Save media details</button>
        </>}>
        <label>Title<input name="title" maxLength={180} required defaultValue={readableMediaName(editingMedia.title||editingMedia.original_name).slice(0,180)}/></label>
        <label>Description<textarea name="description" maxLength={1000} defaultValue={String(editingMedia.description??"")}/></label>
        <label>Alternative text<input name="alt_text" maxLength={180} defaultValue={String(editingMedia.alt_text??"")}/></label>
        <label>Category<input name="category" maxLength={80} defaultValue={String(editingMedia.category??"")}/></label>
        <label>Classification<select name="visibility" defaultValue={String(editingMedia.visibility??"INHERIT")}>
          <option value="INHERIT">Follow content publication</option><option value="PRIVATE">Private only</option><option value="PUBLIC_ELIGIBLE">Eligible for public assignment</option>
        </select></label>
      </CmsDialog>}
      {(pdfPreview||preview)&&!mode&&<CmsDialog title="Media preview" onClose={()=>{setPreview("");setPdfPreview("");}}
        actions={<button className="secondary" type="button" onClick={()=>{setPreview("");setPdfPreview("");}}>Close</button>}>
        {pdfPreview?<iframe src={pdfPreview} title="Private PDF preview" className="cms-media-pdf-frame"/>
          :<img src={preview} alt="Private CMS upload preview" className="cms-form-preview"/>}
      </CmsDialog>}
    </section>}

    {error && !mode && !editingMedia && !uploadDialog && <div className="error" role="alert">{error}</div>}
    {success && <div className="m05-success" role="status">{success}</div>}

    {!isMediaLibrary&&<>
    <div className={activeModule==="cms"?"m05-toolbar cms-toolbar":"m05-toolbar"}>
      <div className="table-search">
        <Search size={17}/>
        <input
          aria-label="Search records"
          placeholder="Search records..."
          value={query}
          onChange={e => {setQuery(e.target.value); setPage(1);}}
        />
      </div>
      <select aria-label="Filter by status" value={status} onChange={e => {setStatus(e.target.value); setPage(1);}}>
        {statusOptions.map(value => <option key={value} value={value}>{value === "ALL" ? "All statuses" : value.replace(/_/g, " ")}</option>)}
      </select>
      <button className="secondary" type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
        <RefreshCw size={16}/> Refresh
      </button>
      <span className="muted">{total} records</span>
      {["claims","events","event-bookings","event-attendance","activity","complaints","cms"].includes(activeModule)&&<>
        <button type="button" className="secondary" disabled={loading||!rows.length} onClick={()=>exportFinanceRows(
          (activeModule==="cms"?name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""):activeModule)+"-page-"+page,rows.map(row=>({
          title:row.title,status:row.status,context:rowContext(row),updated_at:row.updated_at
        })))}>Export current page CSV</button>
        <button type="button" className="secondary" disabled={loading||!rows.length} onClick={()=>printReport(name,rows.map(row=>({
          title:row.title,status:row.status,context:rowContext(row),updated_at:row.updated_at
        })))}>Print current page</button>
      </>}
      {withdrawal&&<button type="button" className="secondary" disabled={loading||!rows.length} onClick={()=>exportFinanceRows(withdrawal.toLowerCase()+"-withdrawals-page-"+page,rows.map(row=>({
        id:row.id,title:row.title,status:row.status,amount:unwrapRecord(row.payload)?.amount,updated_at:row.updated_at
      })))}>Export current page CSV</button>}
    </div>

    {scope&&unclassified>0&&<p className="muted">{unclassified} matching legacy records need a category before they can appear on this page.</p>}
    {withdrawal&&<p className="muted">These records track withdrawal requests. Payouts are unavailable.{unclassified>0&&" "+unclassified+" matching legacy records have no declared withdrawal type and need review."}</p>}
    {error && mode && <div className="error" role="alert">{error}</div>}
    <div className={activeModule==="cms"?"table-scroll cms-table-scroll":"table-scroll"} tabIndex={activeModule==="cms"?0:undefined} role={activeModule==="cms"?"region":undefined} aria-label={activeModule==="cms"?"CMS records":undefined}>
      <table className="m05-table">
        <thead><tr>
          <th>Record</th>
          <th>Context</th>
          <th>Amount / date</th>
          <th>Status</th>
          <th>Actions</th>
        </tr></thead>
        <tbody>
          {rows.map((row, index) => {
            const rowStatus = String(row.status ?? "UNSPECIFIED");
            const actions = actionsFor(activeModule, row.status, closureAvailable);
            return <tr key={String(row.id ?? `${rowTitle(row, index)}-${index}`)}>
              <td><strong>{rowTitle(row, index)}</strong></td>
              <td>{rowContext(row)}</td>
              <td>{rowAmountOrDate(row)}</td>
              <td><span className={`m05-status ${rowStatus.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{rowStatus.replace(/_/g, " ")}</span></td>
              <td><div className="m05-actions">
                <button className="secondary" type="button" onClick={() => openDetail(row)}><Eye size={14}/> Details</button>
                {activeModule !== "activity" && (!withdrawal||row.status==="DRAFT") && <button className="secondary" type="button" onClick={() => openEdit(row)}><FilePlus2 size={14}/> Edit</button>}
                {actions.map(action => <button
                  className="secondary"
                  type="button"
                  key={action}
                  disabled={busyId === row.id}
                  onClick={() => activeModule==="cms"&&action==="publish"?setPublishingCms(row):void runAction(row,action)}
                >{busyId === row.id ? <LoaderCircle size={14} className="admin-spin"/> : action === "submit" ? <Send size={14}/> : action === "archive" ? <Archive size={14}/> : <Check size={14}/>}
                  {actionLabels[action]}
                </button>)}
              </div></td>
            </tr>;
          })}
        </tbody>
      </table>
      {!rows.length && <div className="empty-state" aria-live="polite">
        {loading ? "Loading records..." : error ? "Records could not be loaded." : "No matching records."}
      </div>}
    </div>

    <div className="pagination">
      <span>Page {page} of {pageCount}</span>
      <div>
        <button className="secondary" type="button" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>
          <ChevronLeft size={16}/> Previous
        </button>
        <button className="secondary" type="button" disabled={page >= pageCount || loading} onClick={() => setPage(value => value + 1)}>
          Next <ChevronRight size={16}/>
        </button>
      </div>
    </div>

    </>}
    {publishingCms&&<CmsDialog title="Confirm publication" compact onClose={()=>setPublishingCms(null)}
      actions={<><button className="secondary" type="button" onClick={()=>setPublishingCms(null)}>Cancel</button>
        <button className="primary" type="button" onClick={()=>{const row=publishingCms;setPublishingCms(null);void runAction(row,"publish");}}>Publish</button></>}>
      <p>Publish {String(publishingCms.title)} using its current visibility settings?</p>
    </CmsDialog>}
    {mode && <Overlay label="Workspace record" kind={activeModule==="cms"?"cms":"drawer"} busy={busy} editable={mode!=="detail"} onClose={closeDrawer}>
      <aside className={activeModule==="cms"?"cms-dialog-layout cms-general-dialog m05-drawer"+(mode==="detail"?" cms-general-detail":""):"drawer m05-drawer"} role={activeModule==="cms"?undefined:"dialog"} aria-modal={activeModule==="cms"?undefined:true}
        aria-label={mode === "detail" ? "Record details" : `${mode} record`}
        onClick={e => e.stopPropagation()}>
        <header>
          <div>
            <span className="eyebrow muted">{config.group}</span>
            <h2>{activeModule==="cms"&&mode!=="detail"?name:mode === "create" ? "Create record" : mode === "edit" ? "Edit record" : "Record details"}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Close drawer" onClick={closeDrawer} disabled={busy}><X/></button>
        </header>

        {error && <div className="error" role="alert">{error}</div>}
        {activeModule === "broadcasts" && <p className="admin-safety-copy">
          External delivery is disabled. Saving and workflow actions update records only; no provider delivery is initiated.
        </p>}

        {(mode === "create" || mode === "edit") && <form className="overlay-form" onSubmit={save}>
          <div className="overlay-form-body">
          {activeModule!=="cms"?config.fields.filter(field=>name!=="Death Claim"||field.name!=="amount").map(renderField):<>
            {!collection&&<label>Section<select required value={form.website_collection||""} onChange={e=>setForm({...form,website_collection:e.target.value})}>
              <option value="">Choose a section</option>
              {(collectionOptions??config.fields.find(f=>f.name==="website_collection")?.options??[]).map(key=><option value={key} key={key}>{key}</option>)}
            </select></label>}
            <div className="quick-fields">{visibleFields.filter(essential).map(renderField)}</div>
            <details className="quick-settings"><summary>Advanced Settings</summary>
              <div className="quick-fields">{visibleFields.filter(f=>!essential(f)).map(renderField)}</div>
            </details>
          </>}
          {activeModule==="cms"&&<details className="quick-settings"><summary>Draft preview</summary>
            <h3>{form.title||"Untitled"}</h3><p>{form.summary}</p><p style={{whiteSpace:"pre-wrap"}}>{form.body}</p>
            {form.website_public_pdf_id&&<button type="button" className="secondary" onClick={()=>void downloadMedia(form.website_public_pdf_id,true)}>Preview selected certificate PDF</button>}
            {pdfPreview&&<iframe src={pdfPreview} title="Selected certificate PDF" className="cms-media-pdf-frame"/>}
            {hasPicker?<DraftPublicPreview key={form.website_public_image_id||"empty"} base={BASE} token={token} value={form.website_public_image_id||""} alt={form.website_image_alt||""}/>:form.website_public_image_id&&<button type="button" className="secondary" onClick={()=>void downloadMedia(form.website_public_image_id,true)}>Preview selected public image</button>}
            {!hasPicker&&preview&&<img src={preview} alt={form.website_image_alt||"Selected CMS image"} style={{maxWidth:"100%",maxHeight:"35vh"}}/>}
          </details>}
          {activeModule==="cms"&&<div className="m05-form-actions">
            <MediaDrop files={mediaFiles} choose={setMediaFiles}><label>New private image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>setMediaFiles(Array.from(event.target.files??[]))}/></label></MediaDrop>
            <button className="secondary" type="button" disabled={!mediaFiles.length||busy} onClick={()=>void uploadMedia()}>{hasPicker?"Upload private attachment":"Upload and select image"}</button>
          </div>}
          </div>
          <div className="m05-form-actions">
            <button type="button" className="secondary" onClick={closeDrawer} disabled={busy}>Cancel</button>
            <button className="primary" disabled={busy}>{busy ? "Saving..." : mode === "create" ? (activeModule==="cms"?"Save Draft":"Create record") : activeModule==="cms"&&selected?.status==="DRAFT"?"Save Draft":"Save changes"}</button>
          </div>
        </form>}

        {mode === "detail" && <>
          {detailLoading && <div className="admin-loading"><LoaderCircle size={17} className="admin-spin"/> Loading record and history...</div>}
          {detail && <>
            <div className="admin-detail-actions">
              {actionsFor(activeModule, detail.status, closureAvailable).map(action => <button className="secondary" type="button" key={action}
                disabled={busyId === detail.id} onClick={() => activeModule==="cms"&&action==="publish"?setPublishingCms(detail):void runAction(detail,action)}>
                {actionLabels[action]}
              </button>)}
              {activeModule!=="activity"&&(!withdrawal||detail.status==="DRAFT")&&
                <button className="secondary" type="button" onClick={() => openEdit(detail)}>Edit</button>}
            </div>
            <div className="admin-detail-list">
              {Object.entries(detail).filter(([key])=>activeModule!=="cms"||["title","status","created_at","updated_at"].includes(key)).map(([key, value]) => <div className="detail-field" key={key}>
                <span>{key.replace(/_/g, " ")}</span><strong>{displayValue(value)}</strong>
              </div>)}
            </div>
            {closureAvailable&&(name==="Death Claim"||activeModule==="complaints")&&<WorkspaceEvidence key={String(detail.id)}
              path={`/${activeModule}/${encodeURIComponent(String(detail.id))}/evidence`} token={token}
              canUpload={name==="Death Claim"?detail.status==="DRAFT":["DRAFT","OPEN","SUBMITTED","APPROVED"].includes(String(detail.status))}/>}
            {activeModule==="cms"&&[["private_media_id","Preview private attachment"],["website_public_image_id","Preview public image"],["website_public_pdf_id","Preview certificate PDF"]].map(([field,label])=>{
              const id=fieldValue(detail,{name:field,label});
              return id?<button key={field} className="secondary" type="button" onClick={()=>void downloadMedia(id,true)}>{label}</button>:null;
            })}
            {activeModule==="cms"&&pdfPreview&&<iframe src={pdfPreview} title="Attached certificate PDF" className="cms-media-pdf-frame"/>}
            {activeModule==="cms"&&preview&&<div><img src={preview} alt="Private CMS upload preview" style={{maxWidth:"100%",maxHeight:"32vh"}}/>
              <button className="secondary" type="button" onClick={()=>setPreview("")}>Close preview</button></div>}
            <section className="admin-history">
              <h3><History size={17}/> History</h3>
              {history.length ? history.map((entry, index) => {
                const timestamp = entry.created_at ?? entry.timestamp ?? entry.updated_at;
                const label = entry.action ?? entry.event ?? entry.status ?? "Record updated";
                const detailText = entry.description ?? entry.reason ?? entry.note ?? entry.details;
                return <article key={String(entry.id ?? `${label}-${index}`)}>
                  <Clock3 size={15}/>
                  <div><strong>{String(label).replace(/_/g, " ")}</strong>
                    {detailText != null && <p>{displayValue(detailText)}</p>}
                    <small>{timestamp == null ? "Time not provided" : displayValue(timestamp)}{entry.actor != null ? ` · ${displayValue(entry.actor)}` : ""}</small>
                  </div>
                </article>;
              }) : <p className="muted">{detailLoading ? "Loading history..." : "No history entries."}</p>}
            </section>
          </>}
        </>}
      </aside>
    </Overlay>}
  </section>;
}

