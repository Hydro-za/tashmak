/** Placeholder shaped like a detail page (title, action row, two columns) so the page does not jump when it arrives. */
export default function DetailLoading() {
  return (
    <div className="page-loading" aria-busy="true" aria-label="Loading page">
      <div className="page-loading-heading">
        <div className="skel" style={{ height: 28, width: 240 }} />
        <div className="skel" style={{ height: 14, width: 320, maxWidth: '70%' }} />
      </div>
      <div className="page-loading-panel"><div className="skel" style={{ height: 40, width: '100%' }} /></div>
      <div className="split">
        <div className="page-loading-panel">{[0, 1, 2, 3, 4].map(i => <div key={i} className="skel" style={{ height: 16, width: `${90 - i * 9}%`, marginBottom: 14 }} />)}</div>
        <div className="page-loading-panel">{[0, 1, 2].map(i => <div key={i} className="skel" style={{ height: 16, width: `${80 - i * 12}%`, marginBottom: 14 }} />)}</div>
      </div>
    </div>
  );
}
