import {PublicImagePicker} from "./PublicImagePicker";
import {MediaDrop} from "./CmsQuick";
import {CmsDialog} from './CmsDialog';
import {exportFinanceRows} from './financeReporting';
import {printReport} from './printReport';
import {prepareCmsImage,type CmsImageCrop} from './cmsImage';
import React,{useEffect,useMemo,useRef,useState} from "react";
import {
  Archive,Check,Eye,FileText,GripVertical,LayoutGrid,List,Maximize,
  Plus,RefreshCw,Search,Send,Star,Upload,ZoomIn,ZoomOut
} from "lucide-react";

const BASE = (import.meta.env.VITE_GHHF_API_ORIGIN || "http://localhost:4001") + "/api/workspaces";
const DEFAULT_SLIDE_DURATION = 5000;

type Row = Record<string, unknown> & {id?: string | number};
type Kind = "gallery" | "certifications" | "hero";

function payloadOf(row: Row): Record<string, unknown> {
  const p = row.payload;
  return p && typeof p === "object" && !Array.isArray(p) ? p as Record<string, unknown> : {};
}
function text(value: unknown): string {
  return value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
}
function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
}

export default function CmsMediaManagement({kind, token}: {kind: Kind; token: string}) {
  const gallery = kind === "gallery";
  const hero = kind === "hero";
  const collection = gallery ? "gallery" : hero ? "hero" : "certifications";
  const [rows, setRows] = useState<Row[]>([]);
  const [mediaRows, setMediaRows] = useState<Row[]>([]);
  const [homepageSlugs,setHomepageSlugs]=useState<Set<string>|null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [albumFilter, setAlbumFilter] = useState("ALL");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [extraAlbums, setExtraAlbums] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [editor, setEditor] = useState<null | {mode: "create" | "edit"; row?: Row}>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [libraryImage,setLibraryImage]=useState("");
  const [formFiles, setFormFiles] = useState<File[]>([]);
  const [crop, setCrop] = useState<CmsImageCrop | "unchanged">("unchanged");
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [previewRow, setPreviewRow] = useState<Row | null>(null);
  const [zoom, setZoom] = useState(1);
  const [dragId, setDragId] = useState<string | null>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const [albumName,setAlbumName]=useState<string|null>(null);
  const [publishRow,setPublishRow]=useState<Row|null>(null);
  const [publishSelected,setPublishSelected]=useState(false);
  const [localPreview,setLocalPreview]=useState<string>("");
  const [mobileFile,setMobileFile]=useState<File|null>(null);
  const [mobilePreview,setMobilePreview]=useState<string>("");
  useEffect(()=>{
    const file=formFiles[0];
    if(!file){setLocalPreview("");return;}
    const url=URL.createObjectURL(file);
    setLocalPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[formFiles]);
  useEffect(()=>{
    const file=mobileFile;
    if(!file){setMobilePreview("");return;}
    const url=URL.createObjectURL(file);
    setMobilePreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[mobileFile]);

  async function api(path: string, options: RequestInit = {}): Promise<Row> {
    const response = await fetch(BASE + path, {
      ...options,
      headers: {"Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {})}
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(text((data as Row).message) || `Request failed (${response.status})`);
    return data as Row;
  }

  async function uploadMedia(file: File): Promise<string> {
    let derivative = file;
    if (gallery && file.type.startsWith("image/") && crop !== "unchanged") {
      derivative = await prepareCmsImage(file, crop);
      if (keepOriginal && derivative !== file) await uploadRaw(file);
    }
    return uploadRaw(derivative);
  }
  async function uploadRaw(file: File): Promise<string> {
    const response = await fetch(`${BASE}/cms/media`, {
      method: "POST",
      headers: {Authorization: `Bearer ${token}`, "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name)},
      body: file
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(text((data as Row).message) || `Upload failed (${response.status})`);
    return String((data as Row).id);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const all: Row[] = [];
        for (let page = 1; ; page++) {
          const data = await api(`/cms?page=${page}&pageSize=100&q=&status=ALL`);
          const batch = (Array.isArray(data.rows) ? data.rows : []) as Row[];
          all.push(...batch);
          if (batch.length < 100 || page * 100 >= Number(data.total || 0)) break;
        }
        const mine = all.filter(row => {
          const p = payloadOf(row);
          if (p.website_collection === collection) return true;
          return !gallery && !hero && p.website_collection == null && String(p.content_type || "").toUpperCase() === "CERTIFICATION";
        });
        mine.sort((a, b) => {
          const oa = Number(payloadOf(a).display_order ?? 1000), ob = Number(payloadOf(b).display_order ?? 1000);
          return oa - ob || text(a.title).localeCompare(text(b.title));
        });
        if (active) {
          setRows(mine);
          if (gallery) setExtraAlbums(all.filter(row=>payloadOf(row).cms_gallery_album===true&&row.status!=="ARCHIVED").map(row=>text(row.title)));
        }
        const media = await api("/cms/media");
        if (active) setMediaRows((Array.isArray(media.rows) ? media.rows : Array.isArray(media) ? media : []) as Row[]);
        try {
          const response=await fetch(`${BASE.replace("/api/workspaces","")}/api/public/website/homepage-content`,{cache:"no-store"});
          const data=response.ok?await response.json():null;
          const items=data?.groups?.[collection];
          if(active)setHomepageSlugs(Array.isArray(items)?new Set(items.map(item=>text(item.slug))):null);
        } catch { if(active)setHomepageSlugs(null); }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to load records.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, kind]);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      const needed = new Set<string>();
      rows.forEach(row => {
        const p = payloadOf(row);
        [p.website_public_image_id, p.website_public_pdf_id].forEach(id => { if (id) needed.add(String(id)); });
      });
      for (const id of needed) {
        if (cancelled) break;
        try {
          const response = await fetch(`${BASE}/cms/media/${encodeURIComponent(id)}/file`, {headers: {Authorization: `Bearer ${token}`}});
          if (!response.ok || cancelled) continue;
          const blob = await response.blob();
          if (cancelled) continue;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setThumbs(prev => ({...prev, [id]: url}));
        } catch { /* preview unavailable */ }
      }
    })();
    return () => { cancelled = true; urls.forEach(u => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, token]);

  const albums = useMemo(() => {
    const set = new Set<string>(extraAlbums);
    rows.forEach(row => { const a = text(payloadOf(row).website_album).trim(); if (a) set.add(a); });
    return [...set].sort();
  }, [rows, extraAlbums]);

  const stats = useMemo(() => ({
    total: rows.length,
    published: rows.filter(r => r.status === "PUBLISHED").length,
    draft: rows.filter(r => r.status === "DRAFT").length,
    featured: rows.filter(r => payloadOf(r).website_featured === "FEATURED").length,
    albums: gallery ? albums.length : 0
  }), [rows, albums, gallery]);

  function publicationLabel(row:Row){
    const p=payloadOf(row);
    if(row.status==="ARCHIVED")return "Archived";
    if(row.status!=="PUBLISHED")return row.status==="DRAFT"?"Saved draft ? publish to make public":"Unpublished";
    if(p.website_visibility!=="PUBLIC_WEBSITE")return "Published internally";
    if(homepageSlugs?.has(text(p.website_slug)))return "Published on homepage";
    const assigned=[p.website_public_image_id,...(hero||gallery?[]:[p.website_public_pdf_id])].filter(Boolean);
    if(!assigned.length)return "Published record ? no public file assigned";
    const files=mediaRows.filter(file=>assigned.includes(file.id));
    if(files.length===assigned.length&&files.every(file=>file.archived_at||file.visibility==="PRIVATE"))return "Published record ? assigned media is private or archived";
    const homepageEnabled=p.website_section_visibility==="VISIBLE"||(p.website_section_visibility==null&&p.website_featured==="FEATURED");
    if(!homepageEnabled)return "Published on collection page ? homepage disabled";
    return homepageSlugs?"Published ? outside the current homepage selection":"Published ? homepage verification unavailable";
  }

  const categories = [...new Set(rows.map(row=>text(payloadOf(row).website_category)).filter(Boolean))].sort();
  const visibleRows = useMemo(() => rows.filter(row => {
    const p = payloadOf(row);
    if (statusFilter !== "ALL" && String(row.status) !== statusFilter) return false;
    if ((gallery || hero) && albumFilter !== "ALL" && text(p.website_album) !== albumFilter) return false;
    if (categoryFilter !== "ALL" && text(p.website_category) !== categoryFilter) return false;
    if (query.trim()) {
      const hay = `${text(row.title)} ${text(p.summary)} ${text(p.website_album)} ${text(p.website_issuer)} ${text(p.website_slug)}`.toLowerCase();
      if (!hay.includes(query.trim().toLowerCase())) return false;
    }
    return true;
  }), [rows, query, statusFilter, albumFilter, categoryFilter, gallery]);

  function openCreate() {
    setError(""); setSuccess("");
    setForm({
      title: "", summary: "", body: "",
      website_album: "", website_image_alt: "", website_issuer: "",
      website_date: "", website_expiry_date: "",
      website_heading: "", website_highlighted_heading: "",
      display_order: String((rows.reduce((m, r) => Math.max(m, Number(payloadOf(r).display_order ?? 0)), 0) || 0) + 10),
      website_section_visibility: "VISIBLE", website_featured: "STANDARD",
      website_cta: "", website_href: "", website_image_focal: "64% 50%",
      website_overlay_darkness: "40%", website_slide_duration: String(DEFAULT_SLIDE_DURATION)
    });
    setFormFiles([]); setMobileFile(null);
    setLibraryImage("");setEditor({mode: "create"});
  }
  function openEdit(row: Row) {
    const p = payloadOf(row);
    setError(""); setSuccess("");
    setForm({
      title: text(row.title), summary: hero && p.summary===row.title ? "" : text(p.summary), body: text(p.body),
      website_category: text(p.website_category), website_album: text(p.website_album), website_image_alt: text(p.website_image_alt),
      website_issuer: text(p.website_issuer), website_date: text(p.website_date).slice(0, 10),
      website_expiry_date: text(p.website_expiry_date).slice(0, 10),
      website_heading: text(p.website_heading), website_highlighted_heading: text(p.website_highlighted_heading),
      display_order: text(p.display_order ?? ""),
      website_section_visibility: text(p.website_section_visibility || "VISIBLE"),
      website_featured: text(p.website_featured || "STANDARD"),
      website_cta: text(p.website_cta), website_href: text(p.website_href),
      website_image_focal: text(p.website_image_focal || "64% 50%"),
      website_overlay_darkness: text(p.website_overlay_darkness || "40%"),
      website_slide_duration: text(p.website_slide_duration ?? String(DEFAULT_SLIDE_DURATION))
    });
    setFormFiles([]); setMobileFile(null);
    setCrop("unchanged");
    setLibraryImage(hero?text(p.website_public_image_id):"");setEditor({mode: "edit", row});
  }
  async function createAlbum() {
    const name=albumName?.trim();
    if(!name)return;
    if(albums.some(album=>album.toLowerCase()===name.toLowerCase())){setError("An album already uses this name.");return;}
    setBusy(true); setError(""); setSuccess("");
    try {
      await api("/cms", {method:"POST",body:JSON.stringify({title:name,payload:{content_type:"PAGE",website_visibility:"INTERNAL",cms_gallery_album:true}})});
      setRefresh(value=>value+1);
      setSuccess(`Album "${name}" created. Assign it when editing photographs.`);
      setAlbumName(null);
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to create album."); }
    finally { setBusy(false); }
  }

  async function saveEditor(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setSuccess("");
    try {
      const basePayload: Row = {
        content_type: hero ? "SLIDER" : gallery ? "PAGE" : "CERTIFICATION",
        website_collection: collection,
        website_visibility: "PUBLIC_WEBSITE",
        summary: form.summary?.trim() || form.title,
        body: form.body || form.summary || form.title,
        website_image_alt: form.website_image_alt || form.title,
        website_section_visibility: form.website_section_visibility,
        website_featured: form.website_featured,
        display_order: form.display_order === "" ? null : Number(form.display_order),
        website_cta: form.website_cta || null,
        website_href: form.website_href || null,
        website_image_focal: form.website_image_focal || "64% 50%",
        website_overlay_darkness: form.website_overlay_darkness || "40%",
        website_slide_duration: form.website_slide_duration === "" ? null : Number(form.website_slide_duration),
        website_heading: form.website_heading || null,
        website_highlighted_heading: form.website_highlighted_heading || null
      };
      if (gallery) {
        basePayload.website_album = form.website_album || null;
        basePayload.website_category = form.website_category || null;
      }
      if (!gallery && !hero) {
        basePayload.website_issuer = form.website_issuer || null;
        basePayload.website_date = form.website_date || null;
        basePayload.website_expiry_date = form.website_expiry_date || null;
      }
      if(hero&&editor?.mode==="create"&&libraryImage&&!formFiles.length){
        const payload:Row={...basePayload,website_public_image_id:libraryImage,website_slug:"hero-"+slugify(form.title)+"-"+Date.now().toString(36)};
        if(mobileFile)payload.website_mobile_image_id=await uploadMedia(mobileFile);
        await api("/cms",{method:"POST",body:JSON.stringify({title:form.title,payload})});
        setSuccess("Slider image saved as a draft.");
      }else if (editor?.mode === "create") {
        if(hero && mobileFile && formFiles.length>1) throw new Error("Pair a mobile image with one desktop image at a time.");
        if (!formFiles.length) throw new Error(hero ? "Select at least one slider image to upload." : gallery ? "Select at least one photograph to upload." : "Select a certificate image or PDF to upload.");
        if (!gallery && !hero && (formFiles.length > 2 || new Set(formFiles.map(file=>file.type==="application/pdf"?"pdf":"image")).size !== formFiles.length)) {
          throw new Error("Select one certificate image, one PDF, or one of each.");
        }
        const suffix = Date.now().toString(36).slice(-6);
        const order = Number(form.display_order || 0);
        if(!gallery && !hero){
          const payload={...basePayload,website_slug:`certifications-${slugify(form.title)}-${suffix}`};
          for(const [index,file] of formFiles.entries()){
            setUploadProgress(`Uploading ${index+1} of ${formFiles.length}`);
            const id=await uploadMedia(file);
            Object.assign(payload,file.type==="application/pdf"?{website_public_pdf_id:id}:{website_public_image_id:id});
          }
          await api("/cms",{method:"POST",body:JSON.stringify({title:form.title,payload})});
        } else {
        for (const [index, file] of formFiles.entries()) {
          setUploadProgress(`Uploading ${index + 1} of ${formFiles.length}`);
          const mediaId = await uploadMedia(file);
          const payload: Row = {...basePayload, display_order: order + index * 10};
          payload.website_public_image_id = mediaId;
          if (hero && mobileFile && index === 0 && formFiles.length === 1) {
            const mobileId = await uploadMedia(mobileFile);
            payload.website_mobile_image_id = mobileId;
          }
          const title = formFiles.length > 1
            ? `${form.title || file.name.replace(/\.[^.]+$/, "")} ${index + 1}`
            : (form.title || file.name.replace(/\.[^.]+$/, ""));
          await api("/cms", {method: "POST", body: JSON.stringify({
            title, payload: {...payload, website_slug: `${slugify(collection)}-${slugify(title)}-${suffix}${formFiles.length > 1 ? `-${index + 1}` : ""}`}
          })});
        }
        }
        setSuccess(hero ? `${formFiles.length} slider image(s) uploaded as drafts. Publish to show on the homepage.` : gallery ? `${formFiles.length} photograph(s) uploaded as drafts. Publish to show on the public website.` : "Certificate uploaded as a draft. Publish to show on the public website.");
      } else if (editor?.row?.id != null) {
        const row = editor.row;
        const existing = payloadOf(row);
        const payload: Row = {...basePayload, website_slug: text(existing.website_slug) || `${slugify(collection)}-${slugify(form.title)}-${Date.now().toString(36).slice(-6)}`};
        if(hero){Object.assign(payload,{...existing,...payload,website_public_image_id:libraryImage});}
        if (formFiles.length) {
          const mediaId = await uploadMedia(formFiles[0]);
          if (!gallery && formFiles[0].type === "application/pdf") payload.website_public_pdf_id = mediaId;
          else payload.website_public_image_id = mediaId;
        }
        if (hero && mobileFile) {
          const mobileId = await uploadMedia(mobileFile);
          payload.website_mobile_image_id = mobileId;
        }
        await api(`/cms/${encodeURIComponent(String(row.id))}`, {
          method: "PATCH", body: JSON.stringify({title: form.title, payload})
        });
        setSuccess("Record updated. Re-publish if it was unpublished for editing.");
      }
      setEditor(null);
      setRefresh(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally { setBusy(false); setUploadProgress(""); }
  }

  async function runAction(row: Row, action: "publish" | "unpublish" | "archive") {
    if (row.id == null) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      await api(`/cms/${encodeURIComponent(String(row.id))}/${action}`, {method: "POST", body: JSON.stringify({})});
      setSuccess(`${action === "publish" ? "Published" : action === "unpublish" ? "Unpublished" : "Archived"}: ${text(row.title)}${action==="publish"?" ? public visibility and homepage settings now apply.":""}`);
      setRefresh(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Unable to ${action}.`);
    } finally { setBusy(false); }
  }

  async function bulkAction(action: "publish" | "unpublish" | "archive") {
    const targets = rows.filter(r => selectedIds.has(String(r.id)));
    if (!targets.length) return;
    setBusy(true); setError(""); setSuccess("");
    let done = 0;
    try {
      for (const row of targets) {
        await api(`/cms/${encodeURIComponent(String(row.id))}/${action}`, {method: "POST", body: JSON.stringify({})});
        done++;
      }
      setSuccess(`${done} record(s) ${action === "publish" ? "published" : action === "unpublish" ? "unpublished" : "archived"}.`);
      setSelectedIds(new Set());
      setRefresh(v => v + 1);
    } catch (e) {
      setError(`${done} done. ${e instanceof Error ? e.message : "Bulk action stopped."}`);
      setRefresh(v => v + 1);
    } finally { setBusy(false); }
  }

  async function replaceFile(row: Row, file: File) {
    if (row.status === "PUBLISHED") { setError("Unpublish this record before replacing its file."); return; }
    setBusy(true); setError(""); setSuccess("");
    try {
      const mediaId = await uploadMedia(file);
      const patch: Row = file.type === "application/pdf" && !gallery && !hero
        ? {website_public_pdf_id: mediaId}
        : {website_public_image_id: mediaId};
      await api(`/cms/${encodeURIComponent(String(row.id))}`, {method: "PATCH", body: JSON.stringify({payload: patch})});
      setSuccess(`File replaced for ${text(row.title)}. Original upload is preserved in CMS media.`);
      setRefresh(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to replace file.");
    } finally { setBusy(false); }
  }

  async function handleDrop(target: Row) {
    if (!dragId || dragId === String(target.id)) return;
    const ordered = [...rows];
    const from = ordered.findIndex(r => String(r.id) === dragId);
    const to = ordered.findIndex(r => String(r.id) === String(target.id));
    if (from < 0 || to < 0) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    setRows(ordered);
    setBusy(true); setError("");
    let skipped = 0;
    try {
      for (const [index, row] of ordered.entries()) {
        if (row.status === "PUBLISHED") { skipped++; continue; }
        await api(`/cms/${encodeURIComponent(String(row.id))}`, {
          method: "PATCH", body: JSON.stringify({payload: {display_order: (index + 1) * 10}})
        });
      }
      setSuccess(skipped ? `Order saved for drafts. ${skipped} published record(s) were not moved — unpublish to reorder them.` : "Display order saved.");
      setRefresh(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save order.");
      setRefresh(v => v + 1);
    } finally { setBusy(false); setDragId(null); }
  }

  function openPreview(row: Row) { setZoom(1); setPreviewRow(row); }
  async function fullscreenPreview() {
    try {
      if(document.fullscreenElement)await document.exitFullscreen();
      else await previewBoxRef.current?.closest("dialog")?.requestFullscreen();
    } catch { /* the viewport dialog remains available */ }
  }

  const reportRows=visibleRows.map(row=>({title:text(row.title),status:text(row.status),visibility:publicationLabel(row),display_order:payloadOf(row).display_order??""}));
  const previewPayload = previewRow ? payloadOf(previewRow) : {};
  const previewImageId = text(previewPayload.website_public_image_id);
  const previewPdfId = text(previewPayload.website_public_pdf_id);

  return <section className="panel m05 admin-workspace cms-media-page">
    <header className="panel-header">
      <div>
        <span className="eyebrow muted">WEBSITE &amp; CMS</span>
        {!hero&&<h2>{gallery ? "Photo Gallery" : "Certifications"}</h2>}
        {uploadProgress&&<p role="status">{uploadProgress}</p>}
        <p>{gallery
          ? "Upload, organize, order and publish photographs for the homepage Gallery carousel."
          : hero
          ? "Upload, order and publish slider images for the homepage hero carousel. Published slides appear automatically on the public website."
          : "Upload, preview and publish official certificates for the homepage Certifications carousel. Only documents uploaded here are shown publicly."}</p>
      </div>
      <div className="m05-form-actions">
        {gallery && <button className="secondary" type="button" onClick={()=>{setError("");setAlbumName("");}} disabled={busy}><Plus size={16}/> Create Album</button>}
        <button className="primary" type="button" onClick={openCreate} disabled={busy}>
          <Upload size={16}/> {gallery ? "Add Photos" : hero ? "Add Slider Image" : "Add Certificate"}
        </button>
      </div>
    </header>

    <div className="cms-media-stats" role="group" aria-label="Summary">
      <div><strong>{stats.total}</strong><span>{hero ? "Total slider images" : gallery ? "Total photographs" : "Total certificates"}</span></div>
      <div><strong>{stats.published}</strong><span>Published</span></div>
      <div><strong>{stats.draft}</strong><span>Draft</span></div>
      <div><strong>{stats.featured}</strong><span>{hero ? "Homepage featured" : "Homepage featured"}</span></div>
      {gallery && <div><strong>{stats.albums}</strong><span>Gallery albums</span></div>}
    </div>

    {error && !editor && albumName===null && !publishRow && !publishSelected && <div className="error" role="alert">{error}</div>}
    {success && <div className="m05-success" role="status">{success}</div>}

    <div className="m05-toolbar cms-toolbar">
      <div className="table-search">
        <Search size={17}/>
        <input aria-label={`Search ${gallery ? "photographs" : hero ? "slider images" : "certificates"}`} placeholder="Search records..." value={query}
          onChange={e => setQuery(e.target.value)}/>
      </div>
      <select aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
        <option value="ALL">All statuses</option>
        <option value="DRAFT">Draft</option>
        <option value="PUBLISHED">Published</option>
        <option value="UNPUBLISHED">Unpublished</option>
        <option value="ARCHIVED">Archived</option>
        <option value="APPROVED">Approved</option>
        <option value="PENDING">Pending</option>
      </select>
      {gallery && <select aria-label="Filter by category" value={categoryFilter} onChange={event=>setCategoryFilter(event.target.value)}>
        <option value="ALL">All categories</option>
        {categories.map(category=><option key={category} value={category}>{category}</option>)}
      </select>}
      {gallery && <select aria-label="Filter by album" value={albumFilter} onChange={e => setAlbumFilter(e.target.value)}>
        <option value="ALL">All albums</option>
        {albums.map(a => <option key={a} value={a}>{a}</option>)}
      </select>}
      <div className="m05-form-actions" role="group" aria-label="View mode">
        <button type="button" className={view === "grid" ? "primary" : "secondary"} onClick={() => setView("grid")} aria-pressed={view === "grid"}><LayoutGrid size={15}/> Grid</button>
        <button type="button" className={view === "list" ? "primary" : "secondary"} onClick={() => setView("list")} aria-pressed={view === "list"}><List size={15}/> List</button>
      </div>
      <button className="secondary" type="button" onClick={() => setRefresh(v => v + 1)} disabled={loading}><RefreshCw size={16}/> Refresh</button>
      <span className="muted">{visibleRows.length} records shown</span>
      <button className="secondary" type="button" disabled={!reportRows.length} onClick={()=>exportFinanceRows(collection,reportRows)}>Export CSV</button>
      <button className="secondary" type="button" disabled={!reportRows.length} onClick={()=>printReport(gallery?"Photo Gallery":hero?"Slider Images":"Certifications",reportRows)}>Print</button>
    </div>

    {selectedIds.size > 0 && <div className="admin-safety-note" role="note">
      <strong>{selectedIds.size} selected.</strong>{" "}
      <button className="secondary" type="button" disabled={busy} onClick={()=>{setError("");setPublishSelected(true);}}><Send size={14}/> Publish selected</button>{" "}
      <button className="secondary" type="button" disabled={busy} onClick={() => void bulkAction("unpublish")}>Unpublish selected</button>{" "}
      <button className="secondary" type="button" disabled={busy} onClick={() => void bulkAction("archive")}><Archive size={14}/> Archive selected</button>{" "}
      <button className="secondary" type="button" onClick={() => setSelectedIds(new Set())}>Clear</button>
    </div>}
    <details className="cms-context-help"><summary>Ordering and publishing help</summary>
      <p>Drag cards to reorder drafts. Unpublish a record before editing, replacing its file or changing its order. Published records with homepage visibility enabled appear on the public website.</p>
    </details>

    {loading ? <div className="empty-state">Loading records…</div> : !visibleRows.length ? (
      <div className="empty-state" aria-live="polite">No {gallery ? "photographs" : hero ? "slider images" : "certificates"} yet. Use “{gallery ? "Add Photos" : hero ? "Add Slider Image" : "Add Certificate"}” to upload the first {gallery ? "photograph" : hero ? "slider image" : "certificate"}.</div>
    ) : view === "grid" ? (
      <div className="cms-media-grid">
        {visibleRows.map(row => {
          const p = payloadOf(row);
          const imgId = text(p.website_public_image_id), pdfId = text(p.website_public_pdf_id);
          const status = String(row.status || "DRAFT");
          return <article key={String(row.id)} className="cms-media-card"
            draggable onDragStart={() => setDragId(String(row.id))} onDragOver={e => e.preventDefault()}
            onDrop={() => void handleDrop(row)}>
            <div className="cms-media-thumb">
              <GripVertical size={16} className="cms-media-grip" aria-hidden="true"/>
              {imgId && thumbs[imgId] ? <img src={thumbs[imgId]} alt={text(p.website_image_alt)} draggable={false}/> :
                pdfId ? <span className="cms-media-pdf"><FileText size={44}/> PDF document</span> :
                <span className="cms-media-pdf"><FileText size={44}/> No file</span>}
              {p.website_featured === "FEATURED" && <span className="cms-media-featured"><Star size={13}/> Featured</span>}
            </div>
            <div className="cms-media-body">
              <label className="cms-media-select">
                <input type="checkbox" checked={selectedIds.has(String(row.id))}
                  onChange={e => setSelectedIds(prev => { const n = new Set(prev); if (e.target.checked) n.add(String(row.id)); else n.delete(String(row.id)); return n; })}/>
                <strong>{text(row.title)}</strong>
              </label>
              <p>{text(p.summary).slice(0, 120)}</p>
              <p className="muted">
                {gallery ? `Album: ${text(p.website_album) || "—"} · ` : hero ? `Duration ${text(p.website_slide_duration ?? DEFAULT_SLIDE_DURATION)}ms · ` : `${text(p.website_issuer) || "—"} · `}
                Order {text(p.display_order ?? "—")} · Homepage {p.website_section_visibility === "HIDDEN" ? "hidden" : "visible"}
              </p>
              <span className={`m05-status ${status.toLowerCase()}`}>{publicationLabel(row)}</span>
              <div className="m05-actions cms-media-actions">
                <button className="secondary" type="button" onClick={() => openPreview(row)} disabled={busy}><Eye size={14}/> Preview</button>
                <button className="secondary" type="button" onClick={() => openEdit(row)} disabled={busy || status === "PUBLISHED"}
                  title={status === "PUBLISHED" ? "Unpublish before editing" : undefined}>Edit</button>
                {["DRAFT", "APPROVED", "UNPUBLISHED"].includes(status) &&
                  <button className="secondary" type="button" onClick={()=>{setError("");setPublishRow(row);}} disabled={busy}><Check size={14}/> Publish</button>}
                {status === "PUBLISHED" &&
                  <button className="secondary" type="button" onClick={() => void runAction(row, "unpublish")} disabled={busy}>Unpublish</button>}
                {["DRAFT", "UNPUBLISHED"].includes(status) &&
                  <button className="secondary" type="button" onClick={() => void runAction(row, "archive")} disabled={busy}><Archive size={14}/> Archive</button>}
                <label className="secondary cms-media-replace" title={status === "PUBLISHED" ? "Unpublish before replacing" : "Replace file"}>
                  Replace
                  <input type="file" hidden disabled={busy || status === "PUBLISHED"}
                    accept={gallery ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,application/pdf"}
                    onChange={e => { const f = e.target.files?.[0]; if (f) void replaceFile(row, f); e.target.value = ""; }}/>
                </label>
              </div>
            </div>
          </article>;
        })}
      </div>
    ) : (
              <div className="table-scroll cms-table-scroll" tabIndex={0} role="region" aria-label={gallery?"Gallery records":hero?"Slider records":"Certificate records"}><table className="m05-table">
        <thead><tr><th></th><th>Title</th><th>{gallery ? "Album" : hero ? "Button text" : "Issuer"}</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{visibleRows.map(row => {
          const p = payloadOf(row); const status = String(row.status || "DRAFT");
          return <tr key={String(row.id)}>
            <td><input type="checkbox" aria-label={`Select ${text(row.title)}`} checked={selectedIds.has(String(row.id))}
              onChange={e => setSelectedIds(prev => { const n = new Set(prev); if (e.target.checked) n.add(String(row.id)); else n.delete(String(row.id)); return n; })}/></td>
            <td><strong>{text(row.title)}</strong></td>
            <td>{gallery ? text(p.website_album) || "—" : hero ? (text(p.website_cta) || "—") : text(p.website_issuer) || "—"}</td>
            <td>{text(p.display_order ?? "—")}</td>
            <td><span className={`m05-status ${status.toLowerCase()}`}>{publicationLabel(row)}</span></td>
            <td><div className="m05-actions">
              <button className="secondary" type="button" onClick={() => openPreview(row)} disabled={busy}><Eye size={14}/> Preview</button>
              <button className="secondary" type="button" onClick={() => openEdit(row)} disabled={busy || status === "PUBLISHED"}>Edit</button>
              {["DRAFT", "APPROVED", "UNPUBLISHED"].includes(status) && <button className="secondary" type="button" onClick={()=>{setError("");setPublishRow(row);}} disabled={busy}>Publish</button>}
              {status === "PUBLISHED" && <button className="secondary" type="button" onClick={() => void runAction(row, "unpublish")} disabled={busy}>Unpublish</button>}
              {["DRAFT", "UNPUBLISHED"].includes(status) && <button className="secondary" type="button" onClick={() => void runAction(row, "archive")} disabled={busy}>Archive</button>}
            </div></td>
          </tr>;
        })}</tbody>
      </table></div>
    )}

    {editor&&<CmsDialog title={editor.mode==="create"?(gallery?"Add Photos":hero?"Add Slider Image":"Add Certificate"):(gallery?"Edit Gallery Photo":hero?"Edit Slider Image":"Edit Certificate")}
      busy={busy} error={error} onClose={()=>{setError("");setEditor(null);}} onSubmit={saveEditor}
      actions={<>
        {uploadProgress&&<span role="status">{uploadProgress}</span>}
        <button className="secondary" type="button" onClick={()=>{setError("");setEditor(null);}} disabled={busy}>Cancel</button>
        <button className="primary" disabled={busy}>{busy?"Saving…":"Save Draft"}</button>
      </>}>
      <MediaDrop files={formFiles} choose={setFormFiles} preview={false} multiple={editor.mode==="create"} pdf={!hero&&!gallery}><label>{editor.mode==="edit"?"Replacement file (optional)":gallery?"Photograph files (multiple allowed)":hero?"Slider image files (multiple allowed)":"Certificate files (image and PDF supported)"}
        <input type="file" multiple={editor.mode==="create"} accept={gallery?"image/jpeg,image/png,image/webp":hero?"image/jpeg,image/png,image/webp":"image/jpeg,image/png,image/webp,application/pdf"}
          onChange={event=>setFormFiles(Array.from(event.target.files??[]))}/>
      </label></MediaDrop>
      {hero&&!formFiles.length&&<PublicImagePicker base={BASE} token={token} rows={mediaRows} busy={busy}
        value={libraryImage} alt={form.website_image_alt} pending={setBusy} update={setMediaRows} choose={setLibraryImage}/>}
      {localPreview&&(formFiles[0]?.type==="application/pdf"
        ?<iframe title="Selected PDF preview" src={localPreview} className="cms-media-pdf-frame"/>
        :<img className="cms-form-preview" src={localPreview} alt="Selected upload preview"/>)}
      {!localPreview&&editor.row&&thumbs[text(payloadOf(editor.row).website_public_image_id)]&&<img className="cms-form-preview"
        src={thumbs[text(payloadOf(editor.row).website_public_image_id)]} alt="Current image"/>}
      <div className="cms-field-pair">
        <label>{gallery?"Title":hero?"Slide title":"Certificate name"}<input required value={form.title||""} onChange={e=>setForm({...form,title:e.target.value})}/></label>
    {gallery?<label>Category<input value={form.website_category||""} onChange={e=>setForm({...form,website_category:e.target.value})}/></label>
      :hero?<></>
      :<label>Issuing authority<input value={form.website_issuer||""} onChange={e=>setForm({...form,website_issuer:e.target.value})}/></label>}
      </div>
      {!gallery&&!hero&&<div className="cms-field-pair">
        <label>Issue date<input type="date" value={form.website_date||""} onChange={e=>setForm({...form,website_date:e.target.value})}/></label>
        <label>Expiry date (optional)<input type="date" value={form.website_expiry_date||""} onChange={e=>setForm({...form,website_expiry_date:e.target.value})}/></label>
      </div>}
      <label>{gallery?"Description":hero?"Slide description":"Certificate description"}<textarea required={!hero} rows={2} value={form.summary||""} onChange={e=>setForm({...form,summary:e.target.value})}/></label>
      {(gallery||hero)&&<div className="cms-field-pair">
          {hero?<MediaDrop files={mobileFile?[mobileFile]:[]} choose={files=>setMobileFile(files[0])}><label>Mobile image (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setMobileFile(e.target.files?.[0]||null)}/>
            {mobileFile&&<span className="muted">Mobile image: {mobileFile.name}</span>}
          </label></MediaDrop>
          :<label>Album / category
            <input list="cms-media-albums" value={form.website_album || ""} onChange={e=>setForm({...form,website_album:e.target.value})} placeholder="Choose or type a new album"/>
            <datalist id="cms-media-albums">{albums.map(a => <option key={a} value={a}/>)}</datalist>
          </label>}
          <label>Alternative text (accessibility)<input value={form.website_image_alt || ""} onChange={e => setForm({...form, website_image_alt: e.target.value})}/></label>
      </div>}
      <p className="muted">Publication status: {text(editor.row?.status||"DRAFT")}</p>
      <details>
        <summary>Advanced Settings</summary>
        <div className="cms-field-pair">
          <label>Optional detailed information<textarea rows={3} value={form.body||""} onChange={e=>setForm({...form,body:e.target.value})}/></label>
          <label>Display order<input type="number" min={0} value={form.display_order||""} onChange={e=>setForm({...form,display_order:e.target.value})}/></label>
        <label>Homepage visibility
          <select value={form.website_section_visibility || "VISIBLE"} onChange={e => setForm({...form, website_section_visibility: e.target.value})}>
            <option value="VISIBLE">Include on homepage when published</option>
            <option value="HIDDEN">Hidden from homepage</option>
          </select>
        </label>
        <label>Featured badge (optional)
          <select value={form.website_featured || "STANDARD"} onChange={e => setForm({...form, website_featured: e.target.value})}>
            <option value="STANDARD">Standard</option>
            <option value="FEATURED">Show Featured badge</option>
          </select>
        </label>
        {gallery && <>
          <label>Image processing (compression / cropping)
            <select value={crop} onChange={e => setCrop(e.target.value as CmsImageCrop | "unchanged")}>
              <option value="unchanged">Keep original file</option>
              <option value="original">Compress without cropping</option>
              <option value="wide">Centre crop 16:9</option>
              <option value="square">Centre crop 1:1</option>
              <option value="portrait">Centre crop 4:5</option>
            </select>
          </label>
          {crop !== "unchanged" && <label><input type="checkbox" checked={keepOriginal} onChange={e => setKeepOriginal(e.target.checked)}/> Also keep the private original upload</label>}
        </>}
        {hero && <>
          <label>Optional heading<textarea rows={2} value={form.website_heading||""} onChange={e=>setForm({...form,website_heading:e.target.value})} placeholder="e.g. Together, we build a brighter tomorrow"/></label>
      <label>Optional highlighted heading<textarea rows={2} value={form.website_highlighted_heading||""} onChange={e=>setForm({...form,website_highlighted_heading:e.target.value})} placeholder="e.g. Moments of service"/></label><label>Button text<textarea rows={2} value={form.website_cta || ""} onChange={e=>setForm({...form,website_cta:e.target.value})} placeholder="e.g. Explore Our Work"/></label>
          <label>Button destination (URL path)<input value={form.website_href || ""} onChange={e=>setForm({...form,website_href:e.target.value})} placeholder="/work"/></label>
          <label>Image focal position<input value={form.website_image_focal || "64% 50%"} onChange={e=>setForm({...form,website_image_focal:e.target.value})} placeholder="64% 50%"/></label>
          <label>Overlay darkness<input type="number" min={0} max={100} value={(form.website_overlay_darkness || "40").replace("%","")} onChange={e=>setForm({...form,website_overlay_darkness:e.target.value + "%"})} />%</label>
          <label>Slide duration (ms)<input type="number" min={1000} max={60000} value={form.website_slide_duration || String(DEFAULT_SLIDE_DURATION)} onChange={e=>setForm({...form,website_slide_duration:e.target.value})} /></label>
          <p className="muted">Recommended image size: 1920 × 1080 pixels (landscape). Original upload is preserved; optimized derivatives are generated through media processing.</p>
        </>}
        </div>
      </details>
    </CmsDialog>}
    {albumName!==null&&<CmsDialog title="Create Album" busy={busy} compact error={error}
      onClose={()=>{setError("");setAlbumName(null);}} onSubmit={event=>{event.preventDefault();void createAlbum();}}
      actions={<><button className="secondary" type="button" disabled={busy} onClick={()=>setAlbumName(null)}>Cancel</button>
        <button className="primary" disabled={busy}>Create Album</button></>}>
      <label>Album name<input value={albumName} onChange={event=>setAlbumName(event.target.value)} maxLength={180} required/></label>
    </CmsDialog>}
    {(publishRow||publishSelected)&&<CmsDialog title="Confirm publication" busy={busy} compact error={error}
      onClose={()=>{setError("");setPublishRow(null);setPublishSelected(false);}}
      actions={<><button className="secondary" type="button" disabled={busy} onClick={()=>{setPublishRow(null);setPublishSelected(false);}}>Cancel</button>
        <button className="primary" type="button" disabled={busy} onClick={()=>{
          const row=publishRow;
          setPublishRow(null);setPublishSelected(false);
          if(row)void runAction(row,"publish");else void bulkAction("publish");
        }}>Publish</button></>}>
      <p>{publishRow?text(publishRow.title):"Selected records"} will be visible on the public website after publication.</p>
    </CmsDialog>}
    {previewRow&&<CmsDialog title={`Preview ${text(previewRow.title)}`} onClose={()=>setPreviewRow(null)}
      actions={<>
          {!gallery && previewImageId && <>
            <button className="secondary" type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - 0.25))}><ZoomOut size={15}/></button>
            <button className="secondary" type="button" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom(z => Math.min(2.5, z + 0.25))}><ZoomIn size={15}/></button>
          </>}
          <button className="secondary" type="button" onClick={() => void fullscreenPreview()}><Maximize size={15}/> Fullscreen</button>
        <button className="secondary" type="button" onClick={()=>setPreviewRow(null)}>Close</button>
      </>}>
      <div ref={previewBoxRef}>
        <p className="muted">{text(previewPayload.summary)}{hero ? "" : !gallery && text(previewPayload.website_issuer) ? ` · ${text(previewPayload.website_issuer)}` : ""}</p>
        {previewImageId && thumbs[previewImageId] ? (
          <div className="cms-media-zoom-pane">
            <img src={thumbs[previewImageId]} alt={text(previewPayload.website_image_alt)}
              style={!gallery ? {width: `${zoom * 100}%`, maxWidth: "none"} : undefined}/>
          </div>
        ) : previewPdfId && thumbs[previewPdfId] ? (
          <iframe title="Certificate PDF preview" src={thumbs[previewPdfId]} className="cms-media-pdf-frame"/>
        ) : <p className="muted">No preview file attached.</p>}
      </div>
    </CmsDialog>}
  </section>;
}
