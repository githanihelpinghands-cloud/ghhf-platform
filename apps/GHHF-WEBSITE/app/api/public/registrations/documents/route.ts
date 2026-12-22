import { forwardJsonToBackend } from '../../../../../lib/registration-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    try {
      const form = await request.formData();
      const file = form.get('file');
      const applicationType = String(form.get('application_type') || '');
      const documentType = String(form.get('document_type') || '');
      const documentSubtype = form.get('document_subtype') ? String(form.get('document_subtype')) : undefined;
      if (!(file instanceof File)) {
        return Response.json({ message: 'Select a document file to upload' }, { status: 400 });
      }
      if (file.size < 1 || file.size > 5242880) {
        return Response.json({ message: 'File size must be between 1 byte and 5 MB' }, { status: 400 });
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const payload = JSON.stringify({
        application_type: applicationType,
        document_type: documentType,
        document_subtype: documentSubtype,
        original_name: file.name,
        mime_type: file.type,
        file_base64: bytes.toString('base64'),
      });
      return await forwardJsonToBackend('/documents', payload);
    } catch {
      return Response.json({ message: 'Unable to read uploaded document' }, { status: 400 });
    }
  }
  const text = await request.text();
  return await forwardJsonToBackend('/documents', text);
}
