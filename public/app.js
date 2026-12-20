const API = '/api';
const imageBase = 'https://image.tmdb.org/t/p/w500';
const state = {
  view:'home', query:'', titles:[], recommendations:[], favorites:new Set(),
  user:JSON.parse(localStorage.getItem('CineMatch-user') || 'null'),
  token:localStorage.getItem('CineMatch-token') || '',
  sliderIndex:0, sliderTimer:null, heroIndex:0, heroTimer:null, heroTransitionTimer:null
};
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
let currentDetailsId = null;

async function api(path, options={}) {
  const headers = {'Content-Type':'application/json', ...(options.headers || {})};
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const response = await fetch(`${API}${path}`, {...options, headers});
  const data = await response.json().catch(()=>({error:'The server returned an invalid response.'}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function escapeHTML(value='') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function persistSession(user, token) {
  state.user = user; state.token = token;
  localStorage.setItem('CineMatch-user', JSON.stringify(user));
  localStorage.setItem('CineMatch-token', token);
  updateLoginButton();
}
function clearSession() {
  state.user = null; state.token = ''; state.favorites.clear();
  localStorage.removeItem('CineMatch-user');
  localStorage.removeItem('CineMatch-token');
  updateLoginButton();
}
async function loadData() {
  const [catalogue, suggestions] = await Promise.all([
    api('/movies'), api('/recommendations')
  ]);
  state.titles = catalogue.movies;
  state.recommendations = suggestions.recommendations;
  if (state.token) {
    try {
      const me = await api('/me');
      state.user = me.user;
      const saved = await api('/favorites');
      state.favorites = new Set(saved.favorites.map(item=>item.id));
      localStorage.setItem('CineMatch-user',JSON.stringify(state.user));
    } catch {
      clearSession();
    }
  } else {
    state.favorites = new Set(JSON.parse(localStorage.getItem('CineMatch-guest-favorites') || '[]'));
  }
  updateLoginButton();
  render();
  renderRecommendations();
  initHeroSlider();
}
function getVisibleTitles() {
  let items = [...state.titles];
  if (state.view==='movies') items=items.filter(item=>item.type==='movie');
  if (state.view==='series') items=items.filter(item=>item.type==='series');
  if (state.view==='favorites') items=items.filter(item=>state.favorites.has(item.id));
  if (state.query) {
    const q=state.query.toLowerCase();
    items=items.filter(item=>`${item.title} ${item.genre} ${item.description}`.toLowerCase().includes(q));
  }
  return items;
}
function createCard(item) {
  const saved=state.favorites.has(item.id);
  return `<article class="movie-card" data-card="${escapeHTML(item.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHTML(item.title)}">
    <img class="poster" src="${imageBase}${item.poster}" alt="${escapeHTML(item.title)} poster" loading="lazy">
    <button class="favorite-icon ${saved?'saved':''}" data-favorite="${escapeHTML(item.id)}" title="Add to My List" aria-label="Add ${escapeHTML(item.title)} to My List">${saved?'✓':'+'}</button>
    <div class="card-content"><h3>${escapeHTML(item.title)}</h3><div class="card-info"><span>${item.year}</span><span>⭐ ${Number(item.rating).toFixed(1)}</span></div></div>
  </article>`;
}
function render() {
  const items=getVisibleTitles();
  const headings={home:'Popular on CineMatch',movies:'Movies',series:'TV Shows',favorites:'My List'};
  $('#pageTitle').textContent=state.query?`Search results for “${state.query}”`:headings[state.view];
  $('#resultText').textContent=state.query?`${items.length} result${items.length===1?'':'s'} found`:'Movies and shows you may like';
  $$('.nav-link').forEach(link=>link.classList.toggle('active',link.dataset.view===state.view));
  const isHome=state.view==='home'&&!state.query;
  $('#recommendationSection').hidden=!isHome;
  const rowNames=isHome?[...new Set(items.map(item=>item.row))]:[headings[state.view]];
  $('#rowsContainer').innerHTML=rowNames.map(name=>{
    const rowItems=isHome?items.filter(item=>item.row===name):items;
    return `<section class="movie-row"><h3 class="row-title">${escapeHTML(name)}</h3><div class="movie-grid">${rowItems.map(createCard).join('')}</div></section>`;
  }).join('');
  $('#emptyState').hidden=items.length!==0;
  if(!items.length) $('#rowsContainer').innerHTML='';
  $('#listCount').textContent=state.favorites.size;
  updateHeroFavorite();
  $$('[data-favorite]').forEach(button=>button.addEventListener('click',event=>{
    event.stopPropagation(); toggleFavorite(button.dataset.favorite);
  }));
  $$('[data-card]').forEach(card=>{
    card.addEventListener('click',()=>openDetails(card.dataset.card));
    card.addEventListener('keydown',event=>{
      if(event.target===card&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openDetails(card.dataset.card);}
    });
  });
  updateDetailsFavorite();
  if(isHome) renderRecommendations();
}
const featuredMovieIds = ['interstellar','inception','dark-knight','oppenheimer','dune-two','avengers-endgame'];
const featuredBackdrops = {
  interstellar:'https://image.tmdb.org/t/p/original/xJHokMbljvjADYdit5fK5VQsXEG.jpg'
};
function getFeaturedMovies() {
  const featured=featuredMovieIds.map(id=>state.titles.find(item=>item.id===id)).filter(Boolean);
  return featured.length?featured:state.titles.filter(item=>item.type==='movie').slice(0,5);
}
function updateHeroFavorite() {
  const button=$('#heroFavorite');
  if(!button) return;
  const id=button.dataset.id;
  const saved=state.favorites.has(id);
  button.classList.toggle('saved',saved);
  button.textContent=saved?'✓ In My List':'＋ My List';
}
function renderHeroIndicators() {
  const holder=$('#heroIndicators');
  const items=getFeaturedMovies();
  holder.innerHTML=items.map((item,index)=>`<button class="hero-dot ${index===state.heroIndex?'active':''}" data-hero-index="${index}" aria-label="Show ${escapeHTML(item.title)}" aria-current="${index===state.heroIndex?'true':'false'}"></button>`).join('');
  holder.querySelectorAll('[data-hero-index]').forEach(dot=>dot.addEventListener('click',()=>showHeroSlide(Number(dot.dataset.heroIndex))));
}
function showHeroSlide(index) {
  const items=getFeaturedMovies();
  if(!items.length) return;
  state.heroIndex=(index+items.length)%items.length;
  const item=items[state.heroIndex];
  const hero=$('#heroSlider');
  const content=$('#heroContent');
  const backdrop=featuredBackdrops[item.id] || `${imageBase.replace('/w500','/original')}${item.poster}`;
  hero.classList.add('is-changing');
  content.classList.add('is-changing');
  clearTimeout(state.heroTransitionTimer);
  state.heroTransitionTimer=setTimeout(()=>{
    hero.style.setProperty('--hero-image',`url("${backdrop}")`);
    $('#heroTitle').textContent=item.title.toUpperCase();
    $('#heroDetails').textContent=`${item.year}  |  ${item.type==='movie'?'Movie':'TV Show'}  |  ${item.genre}  |  ★ ${Number(item.rating).toFixed(1)}`;
    $('#heroDescription').textContent=item.description;
    $('#heroFavorite').dataset.id=item.id;
    updateHeroFavorite();
    renderHeroIndicators();
    requestAnimationFrame(()=>{
      hero.classList.remove('is-changing');
      content.classList.remove('is-changing');
    });
  },220);
}
function startHeroSlider() {
  stopHeroSlider();
  if(getFeaturedMovies().length<2) return;
  state.heroTimer=setInterval(()=>showHeroSlide(state.heroIndex+1),4000);
}
function stopHeroSlider() {
  if(state.heroTimer) clearInterval(state.heroTimer);
  state.heroTimer=null;
}
function initHeroSlider() {
  const items=getFeaturedMovies();
  if(!items.length) return;
  state.heroIndex=Math.max(0,items.findIndex(item=>item.id==='interstellar'));
  // Keep the original Interstellar hero as the opening slide.
  const first=items[state.heroIndex];
  $('#heroTitle').textContent=first.title.toUpperCase();
  $('#heroDetails').textContent=`${first.year}  |  ${first.type==='movie'?'Movie':'TV Show'}  |  ${first.genre}  |  ★ ${Number(first.rating).toFixed(1)}`;
  $('#heroDescription').textContent=first.description;
  $('#heroFavorite').dataset.id=first.id;
  if(featuredBackdrops[first.id]) $('#heroSlider').style.setProperty('--hero-image',`url("${featuredBackdrops[first.id]}")`);
  updateHeroFavorite();
  renderHeroIndicators();
  startHeroSlider();
}

function recommendationCard(item) {
  return `<article class="recommend-card" data-card="${escapeHTML(item.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHTML(item.title)}">
    <img src="${imageBase}${item.poster}" alt="${escapeHTML(item.title)} poster" loading="lazy">
    <div class="recommend-card-info"><span>${escapeHTML(item.genre)} · ${item.year}</span><h4>${escapeHTML(item.title)}</h4><span class="recommend-rating">★ ${Number(item.rating).toFixed(1)}</span></div>
  </article>`;
}
function renderRecommendations() {
  const track=$('#recommendTrack');
  if(!track) return;
  const items=state.recommendations.length?state.recommendations:state.titles.slice(0,10);
  track.innerHTML=items.map(recommendationCard).join('');
  state.sliderIndex=0;
  track.querySelectorAll('[data-card]').forEach(card=>{
    card.addEventListener('click',()=>openDetails(card.dataset.card));
    card.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();openDetails(card.dataset.card);}
    });
  });
  updateSlider();
  startSlider();
}
function visibleSliderCards() {
  if(window.innerWidth<=560) return 1.25;
  if(window.innerWidth<=850) return 2.25;
  if(window.innerWidth<=1100) return 3.25;
  return 4.25;
}
function updateSlider() {
  const track=$('#recommendTrack');
  if(!track || !track.children.length) return;
  const card=track.querySelector('.recommend-card');
  if(!card) return;
  const gap=parseFloat(getComputedStyle(track).gap)||16;
  const step=card.getBoundingClientRect().width+gap;
  const max=Math.max(0,track.children.length-Math.floor(visibleSliderCards()));
  state.sliderIndex=Math.min(state.sliderIndex,max);
  track.style.transform=`translateX(${-state.sliderIndex*step}px)`;
}
function moveSlider(direction) {
  const max=Math.max(0,$('#recommendTrack').children.length-Math.floor(visibleSliderCards()));
  state.sliderIndex=state.sliderIndex+direction;
  if(state.sliderIndex>max) state.sliderIndex=0;
  if(state.sliderIndex<0) state.sliderIndex=max;
  updateSlider();
}
function startSlider() {
  stopSlider();
  state.sliderTimer=setInterval(()=>moveSlider(1),4200);
}
function stopSlider() {
  if(state.sliderTimer) clearInterval(state.sliderTimer);
  state.sliderTimer=null;
}
async function toggleFavorite(id) {
  const item=state.titles.find(title=>title.id===id);
  if(!item) return;
  const wasSaved=state.favorites.has(id);
  try {
    if(state.user) {
      const result=await api(`/favorites/${encodeURIComponent(id)}`,{method:wasSaved?'DELETE':'POST'});
      state.favorites=new Set(result.favorites);
    } else {
      if(wasSaved) state.favorites.delete(id); else state.favorites.add(id);
      localStorage.setItem('CineMatch-guest-favorites',JSON.stringify([...state.favorites]));
    }
    showToast(`${item.title} ${wasSaved?'removed from':'added to'} My List`);
    render();
    if(state.user) {
      const suggestions=await api('/recommendations');
      state.recommendations=suggestions.recommendations;
      renderRecommendations();
    }
  } catch(error) { showToast(error.message); }
}
function openDetails(id) {
  const item=state.titles.find(title=>title.id===id);
  if(!item) return;
  currentDetailsId=id;
  $('#detailsPoster').src=`${imageBase}${item.poster}`;
  $('#detailsPoster').alt=`${item.title} poster`;
  $('#detailsType').textContent=item.type==='movie'?'Movie':'TV Show';
  $('#detailsTitle').textContent=item.title;
  $('#detailsMeta').textContent=`${item.year}  •  ${item.type==='movie'?'Movie':'TV Show'}  •  ${item.genre}`;
  $('#detailsRating').textContent=`★ ${Number(item.rating).toFixed(1)} / 10`;
  $('#detailsCast').textContent=(item.cast || []).join(' · ') || 'Cast information unavailable';
  $('#detailsDescription').textContent=item.overview || item.description;
  updateDetailsFavorite();
  $('#detailsModal').hidden=false;
  document.body.style.overflow='hidden';
}
function updateDetailsFavorite() {
  if(!currentDetailsId) return;
  const saved=state.favorites.has(currentDetailsId);
  $('#detailsFavorite').classList.toggle('saved',saved);
  $('#detailsFavorite').textContent=saved?'✓ In My List':'＋ My List';
}
function closeDetails() {
  $('#detailsModal').hidden=true; currentDetailsId=null; document.body.style.overflow='';
}
function changeView(view) {
  state.view=view; state.query='';
  $('#searchInput').value=''; $('#searchBar').hidden=true;
  $('#mainNav').classList.remove('open'); render();
  $('#catalog').scrollIntoView({behavior:'smooth'});
}
function showToast(message) {
  const toast=$('#toast'); toast.textContent=message; toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer=setTimeout(()=>toast.classList.remove('show'),2400);
}
function updateLoginButton() { $('#loginButton').textContent=state.user?'Logout':'Login'; }
function switchAuthForm(type) {
  $$('.auth-tab').forEach(tab=>tab.classList.toggle('active',tab.dataset.auth===type));
  $('#loginForm').hidden=type!=='login'; $('#registerForm').hidden=type!=='register';
  $('#registerError').textContent='';
}
function closeLogin() { $('#loginModal').hidden=true; document.body.style.overflow=''; }
async function handleLogin(event) {
  event.preventDefault();
  try {
    const result=await api('/auth/login',{method:'POST',body:JSON.stringify({
      email:$('#email').value.trim(),password:$('#password').value
    })});
    persistSession(result.user,result.token);
    const saved=await api('/favorites');
    state.favorites=new Set(saved.favorites.map(item=>item.id));
    const suggestions=await api('/recommendations');
    state.recommendations=suggestions.recommendations;
    closeLogin(); event.target.reset(); render(); renderRecommendations();
    showToast('Welcome back!');
  } catch(error) { showToast(error.message); }
}
async function handleRegister(event) {
  event.preventDefault();
  const password=$('#registerPassword').value;
  if(password!==$('#confirmPassword').value) {
    $('#registerError').textContent='Passwords do not match.'; return;
  }
  try {
    const result=await api('/auth/register',{method:'POST',body:JSON.stringify({
      name:$('#registerName').value.trim(),email:$('#registerEmail').value.trim(),password
    })});
    persistSession(result.user,result.token);
    state.favorites=new Set();
    closeLogin(); event.target.reset(); render(); renderRecommendations();
    showToast('Account created successfully');
  } catch(error) { $('#registerError').textContent=error.message; }
}

$$('[data-view]').forEach(button=>button.addEventListener('click',event=>{
  event.preventDefault(); changeView(button.dataset.view);
}));
$('#menuButton').addEventListener('click',()=>$('#mainNav').classList.toggle('open'));
$('#searchButton').addEventListener('click',()=>{$('#searchBar').hidden=false;$('#searchInput').focus();});
$('#closeSearch').addEventListener('click',()=>{$('#searchBar').hidden=true;state.query='';$('#searchInput').value='';render();});
$('#searchInput').addEventListener('input',event=>{state.query=event.target.value.trim();render();});
$('#loginButton').addEventListener('click',async()=>{
  if(state.user) {
    try { await api('/auth/logout',{method:'POST'}); } catch {}
    clearSession(); showToast('Logged out successfully'); render();
  } else {
    switchAuthForm('login'); $('#loginModal').hidden=false; document.body.style.overflow='hidden';
  }
});
$$('.auth-tab').forEach(tab=>tab.addEventListener('click',()=>switchAuthForm(tab.dataset.auth)));
$('#closeModal').addEventListener('click',closeLogin);
$('#loginModal').addEventListener('click',event=>{if(event.target===event.currentTarget)closeLogin();});
$('#loginForm').addEventListener('submit',handleLogin);
$('#registerForm').addEventListener('submit',handleRegister);
$('#closeDetails').addEventListener('click',closeDetails);
$('#detailsModal').addEventListener('click',event=>{if(event.target===event.currentTarget)closeDetails();});
$('#detailsFavorite').addEventListener('click',()=>{if(currentDetailsId)toggleFavorite(currentDetailsId);});
$('#heroFavorite').addEventListener('click',()=>toggleFavorite($('#heroFavorite').dataset.id));
$('#heroPrev').addEventListener('click',()=>{showHeroSlide(state.heroIndex-1);startHeroSlider();});
$('#heroNext').addEventListener('click',()=>{showHeroSlide(state.heroIndex+1);startHeroSlider();});
$('#heroSlider').addEventListener('mouseenter',stopHeroSlider);
$('#heroSlider').addEventListener('mouseleave',startHeroSlider);
$('#heroSlider').addEventListener('focusin',stopHeroSlider);
$('#heroSlider').addEventListener('focusout',startHeroSlider);
$('#recommendPrev').addEventListener('click',()=>{moveSlider(-1);startSlider();});
$('#recommendNext').addEventListener('click',()=>{moveSlider(1);startSlider();});
$('#recommendViewport').addEventListener('mouseenter',stopSlider);
$('#recommendViewport').addEventListener('mouseleave',startSlider);
$('#recommendViewport').addEventListener('focusin',stopSlider);
$('#recommendViewport').addEventListener('focusout',startSlider);
window.addEventListener('resize',updateSlider);
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'){closeLogin();closeDetails();$('#searchBar').hidden=true;}
});
loadData().catch(error=>{
  console.error(error);
  $('#pageTitle').textContent='Unable to connect to CineMatch';
  $('#resultText').textContent='Please start the backend server and refresh this page.';
  showToast(error.message);
});
