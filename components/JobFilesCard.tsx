import JobFiles from './JobFiles';
import FileUploader from './FileUploader';

/** Files for a job: artwork and production files for everyone assigned, with an uploader scoped to what the viewer's role adds. */
export default function JobFilesCard({ b, canFinal, kinds, canUpload = true }: { b: any; canFinal: boolean; kinds?: string[]; canUpload?: boolean }) {
  const itemNames = Object.fromEntries(b.items.map((i: any) => [i.id, i.product_name]));
  const started = ['in_production', 'qc', 'rework'].includes(b.job.status);
  return <section className="card">
    <h2>Files</h2>
    <JobFiles jobId={b.job.id} files={b.files} urls={b.urls} names={b.names} canFinal={canFinal} itemNames={itemNames} productionStarted={started} />
    {canUpload && <details className="uploadbox" open={!b.files.length}><summary>Upload files</summary>
      <FileUploader jobId={b.job.id} items={b.items.map((i: any) => ({ id: i.id, name: i.product_name }))} kinds={kinds} />
      <p className="help">PNG, JPG, PDF, AI, PSD, ZIP up to 25 MB each.</p></details>}
  </section>;
}
