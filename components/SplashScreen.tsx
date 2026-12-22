import Logo from './Logo';

// Once per visit: the logo and a loading line over the app, then a fade. It is plain HTML + CSS painted with the
// first frame (no wait for JavaScript); the script only marks the visit and times the fade. Skipped when already
// seen this visit. The splash never blocks taps once it starts fading.
const SCRIPT = `(function(){var d=document.documentElement;try{if(location.pathname.indexOf('/q/')===0||sessionStorage.getItem('tk-splash')){d.dataset.splash='skip';return}sessionStorage.setItem('tk-splash','1')}catch(e){}
var r=matchMedia('(prefers-reduced-motion: reduce)').matches;setTimeout(function(){d.dataset.splash='out';setTimeout(function(){d.dataset.splash='skip'},400)},r?350:1150)})()`;

export default function SplashScreen() {
  return <>
    <div id="splash" aria-hidden="true"><div className="splash-in"><Logo width={230} /><span className="splash-bar"><i /></span></div></div>
    <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
  </>;
}
