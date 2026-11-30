const SKILLS=["Mason","Carpenter","Electrician","Plumber","Painter","Farm labour","Driver","Cook / Helper","Loader","Cleaner","Tailor","Welder"];
const $=s=>document.querySelector(s);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2500)}
function debounce(fn,ms=300){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)}}
function localDateValue(d){return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function formatDMY(value){
  if(!value)return "";
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if(!match)return "";
  const [,year,month,day]=match;
  const date=new Date(`${value}T00:00:00`);
  if(Number.isNaN(date.getTime())||localDateValue(date)!==value)return "";
  return`${day}/${month}/${year}`;
}
function renderBySkill(container,rows,skillsForRow,renderCard,emptyMessage,selectedSkill){
  if(!rows.length){container.innerHTML=`<div class="empty">${emptyMessage}</div>`;return}
  const grouped=new Map(SKILLS.map(skill=>[skill,[]]));
  rows.forEach(row=>skillsForRow(row).forEach(skill=>{
    if(grouped.has(skill)&&(!selectedSkill||selectedSkill===skill))grouped.get(skill).push(row);
  }));
  container.innerHTML=[...grouped].filter(([,items])=>items.length).map(([skill,items])=>`
    <div class="category-group">
      <h3 class="category-title">${esc(skill)}</h3>
      <div class="category-list">${items.map(renderCard).join("")}</div>
    </div>`).join("");
}

async function api(path,opts){
  const r=await fetch(path,opts);
  const d=await r.json().catch(()=>({}));
  if(!r.ok){
    const message=d&&typeof d.error==="string"?d.error:
      r.status===404
        ?"API route not found. Restart the server to load the latest routes."
        :`Request failed (HTTP ${r.status}). Please try again.`;
    throw new Error(message);
  }
  return d;
}
const post=(p,body)=>api(p,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});

function sortListings(rows,sort){
  return[...rows].sort((a,b)=>{
    if(sort==="newest")return String(b.created||"").localeCompare(String(a.created||""))||b.id-a.id;
    if(sort==="wage-low")return a.wage-b.wage||b.id-a.id;
    if(sort==="wage-high")return b.wage-a.wage||b.id-a.id;
    return b.score-a.score||b.id-a.id;
  });
}

async function renderJobs(){
  const q=new URLSearchParams({skill:$("#fSkill").value,town:$("#fTown").value});
  try{
    const rows=sortListings(await api("/api/jobs?"+q),$("#jobSort").value);
    renderBySkill($("#jobList"),rows,j=>[j.skill],j=>`
      <article class="item ${j.score>=100?"hi":""}" id="job-${j.id}">
        <div class="top"><strong>${esc(j.title)}</strong><span class="pill ${j.score>=100?"ok":""}">${j.score}% match</span></div>
        <div class="meta">${esc(j.skill)} · ${esc(j.town)}${j.job_date ? ` · ${formatDMY(j.job_date)}` : ""}</div>
        <div><b>₹${j.wage}</b> per day · Posted by ${esc(j.owner)}</div>
        <a class="call" href="tel:+91${esc(j.phone)}" aria-label="Call ${esc(j.phone)}"><span>Call</span> <strong>${esc(j.phone)}</strong></a>
        <div class="card-actions">
          <button type="button" data-share-type="job" data-share-id="${j.id}" data-share-title="${esc(j.title)}">Share on WhatsApp</button>
          <button class="report-btn" type="button" data-report-type="job" data-report-id="${j.id}" data-report-title="${esc(j.title)}">Report</button>
          <button class="delete-btn" type="button" data-delete-type="job" data-id="${j.id}" aria-label="Delete job: ${esc(j.title)}">Delete job</button>
        </div>
      </article>`,"No jobs found for this skill yet. Try another skill or check back soon.",$("#fSkill").value);
  }catch(e){$("#jobList").innerHTML=`<div class="empty">Could not load jobs. Check your internet and refresh.</div>`}
}

async function renderWorkers(){
  const q=new URLSearchParams({skill:$("#wSkill").value,town:$("#wTown").value,availableOn:$("#wDate").value});
  try{
    const rows=sortListings(await api("/api/workers?"+q),$("#workerSort").value);
    renderBySkill($("#workerList"),rows,w=>w.skills,w=>`
      <article class="item ${w.score>=100?"hi":""}" id="worker-${w.id}">
        <div class="top"><strong>${esc(w.name)}</strong><span class="pill ${w.score>=100?"ok":""}">${w.score}% match</span></div>
        <div class="meta">${w.skills.map(esc).join(", ")} · ${esc(w.town)}</div>
        ${w.availability_date ? `<div>Available from ${formatDMY(w.availability_date)}</div>` : ""}
        <div>Expects <b>₹${w.wage}</b> per day</div>
        <a class="call" href="tel:+91${esc(w.phone)}" aria-label="Call ${esc(w.phone)}"><span>Call</span> <strong>${esc(w.phone)}</strong></a>
        <div class="card-actions">
          <button type="button" data-share-type="worker" data-share-id="${w.id}" data-share-title="${esc(w.name)}">Share on WhatsApp</button>
          <button class="report-btn" type="button" data-report-type="worker" data-report-id="${w.id}" data-report-title="${esc(w.name)}">Report</button>
          <button class="delete-btn" type="button" data-delete-type="worker" data-id="${w.id}" aria-label="Delete worker: ${esc(w.name)}">Delete worker</button>
        </div>
      </article>`,"No workers found for this skill yet.",$("#wSkill").value);
  }catch(e){$("#workerList").innerHTML=`<div class="empty">Could not load workers. Check your internet and refresh.</div>`}
}

function setActiveTab(tabId){
  document.querySelectorAll("nav button").forEach(button=>{
    button.setAttribute("aria-selected",button.dataset.tab===tabId);
  });
  document.querySelectorAll("main section").forEach(section=>{
    section.classList.toggle("on",section.id===tabId);
  });
}

function updateTheme(theme,save){
  document.documentElement.dataset.theme=theme;
  const isDark=theme==="dark";
  $("#themeToggle").textContent=isDark?"Light mode":"Dark mode";
  $("#themeToggle").setAttribute("aria-label",`Switch to ${isDark?"light":"dark"} mode`);
  $("#themeToggle").setAttribute("aria-pressed",isDark);
  if(save){
    try{localStorage.setItem("kaam-match-theme",theme)}
    catch(e){toast("Theme changed, but this browser could not save the preference.")}
  }
}

function focusSharedListing(){
  const match=/^#(job|worker)-([1-9]\d*)$/.exec(window.location.hash);
  if(!match)return;
  const [,type,id]=match;
  setActiveTab(type==="worker"?"workers":"find");
  const listing=document.getElementById(`${type}-${id}`);
  if(listing)listing.scrollIntoView({behavior:"smooth",block:"center"});
  else toast("That listing is no longer available.");
}

function init(){
  const today=new Date();today.setHours(0,0,0,0);
  const lastDate=new Date(today);lastDate.setMonth(lastDate.getMonth()+12);
  [$("#workerForm [name=availability_date]"),$("#jobForm [name=job_date]"),$("#wDate")].forEach(input=>{
    input.min=localDateValue(today);input.max=localDateValue(lastDate);
  });
  const opts=`<option value="">Any skill</option>`+SKILLS.map(s=>`<option>${s}</option>`).join("");
  $("#fSkill").innerHTML=opts;$("#wSkill").innerHTML=opts;
  $("#jobSkill").innerHTML=SKILLS.map(s=>`<option>${s}</option>`).join("");
  $("#workerSkills").innerHTML=SKILLS.map(s=>`<label><input type="checkbox" value="${s}">${s}</label>`).join("");
  let savedTheme="dark";
  try{savedTheme=localStorage.getItem("kaam-match-theme")||"dark"}
  catch(e){toast("Theme preference could not be loaded from this browser.")}
  updateTheme(savedTheme==="light"?"light":"dark",false);
  Promise.all([renderJobs(),renderWorkers()]).then(focusSharedListing);
}

document.querySelectorAll("nav button").forEach(b=>b.addEventListener("click",()=>{
  setActiveTab(b.dataset.tab);
}));

$("#fSkill").addEventListener("input",renderJobs);
$("#fTown").addEventListener("input",debounce(renderJobs));
$("#jobSort").addEventListener("change",renderJobs);
$("#wSkill").addEventListener("input",renderWorkers);
$("#wTown").addEventListener("input",debounce(renderWorkers));
$("#wDate").addEventListener("change",renderWorkers);
$("#workerSort").addEventListener("change",renderWorkers);

async function deleteRecord(type,id){
  const label=type==="worker"?"worker profile":"job post";
  if(!window.confirm(`Delete this ${label}? This cannot be undone.`))return;
  const adminKey=window.prompt("Enter the admin key to delete as admin. Leave blank to verify ownership by phone.");
  if(adminKey===null)return;
  try{
    if(adminKey.trim()){
      const trimmedAdminKey=adminKey.trim();
      await api(`/api/${type==="worker"?"workers":"jobs"}/${encodeURIComponent(id)}`,{
        method:"DELETE",
        headers:{"X-Admin-Key":trimmedAdminKey}
      });
    }else{
      const phoneNumber=window.prompt("Enter the phone number associated with this item:");
      if(phoneNumber===null)return;
      const normalizedPhone=String(phoneNumber).replace(/\D/g,"").replace(/^91(?=\d{10}$)/,"");
      if(!/^\d{10}$/.test(normalizedPhone)){toast("Enter a valid 10-digit phone number.");return}
      await post("/api/deletions/request",{type,id,phone:normalizedPhone});
      const code=window.prompt("Enter the verification code sent to that phone:");
      if(code===null)return;
      await post("/api/deletions/confirm",{type,id,phone:normalizedPhone,code});
    }
    if(type==="worker")await renderWorkers();
    else await renderJobs();
    toast(`${type==="worker"?"Worker profile":"Job post"} deleted`);
  }catch(err){toast(err.message)}
}

let reportTarget=null;

document.addEventListener("click",event=>{
  const shareButton=event.target.closest("[data-share-type]");
  if(shareButton){
    const url=new URL(window.location.href);
    url.search="";
    url.hash=`${shareButton.dataset.shareType}-${shareButton.dataset.shareId}`;
    const text=`${shareButton.dataset.shareTitle} on Kaam Match: ${url.toString()}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`,"_blank","noopener,noreferrer");
    return;
  }
  const reportButton=event.target.closest("[data-report-type]");
  if(reportButton){
    reportTarget={type:reportButton.dataset.reportType,id:reportButton.dataset.reportId};
    $("#reportTitle").textContent=`Report ${reportTarget.type==="worker"?"worker profile":"job post"}`;
    $("#reportForm").reset();
    $("#reportDialog").showModal();
    return;
  }
  const deleteButton=event.target.closest("[data-delete-type][data-id]");
  if(deleteButton)deleteRecord(deleteButton.dataset.deleteType,deleteButton.dataset.id);
});

$("#workerForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const skills=[...e.target.querySelectorAll("#workerSkills input:checked")].map(i=>i.value);
  if(!skills.length){toast("Choose at least one skill");return}
  try{
    const result=await post("/api/workers",{name:f.get("name"),phone:f.get("phone"),town:f.get("town"),availability_date:f.get("availability_date"),wage:+f.get("wage"),skills});
    e.target.reset();renderWorkers();toast(result.updated?"Profile updated":"Profile saved");
  }catch(err){toast(err.message)}
});

$("#jobForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  try{
    await post("/api/jobs",{title:f.get("title"),skill:f.get("skill"),town:f.get("town"),wage:+f.get("wage"),job_date:f.get("job_date"),owner:f.get("owner"),phone:f.get("phone")});
    e.target.reset();renderJobs();toast("Job published");
  }catch(err){toast(err.message)}
});

$("#reportForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!reportTarget){toast("Choose a listing to report.");return}
  const reason=new FormData(event.currentTarget).get("reason");
  try{
    await post("/api/reports",{type:reportTarget.type,id:reportTarget.id,reason});
    $("#reportDialog").close();
    reportTarget=null;
    toast("Report sent to the site administrator.");
  }catch(err){toast(err.message)}
});

$("#cancelReport").addEventListener("click",()=>{
  $("#reportDialog").close();
  reportTarget=null;
});

$("#contactForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const form=event.currentTarget;
  const values=new FormData(form);
  const submitButton=form.querySelector('button[type="submit"]');
  submitButton.disabled=true;
  submitButton.textContent="Sending...";
  try{
    const result=await post("/api/contact",{
      name:values.get("name"),
      contact:values.get("contact"),
      message:values.get("message")
    });
    form.reset();
    toast(result.warning||"Your message has been received.");
  }catch(err){toast(err.message)}
  finally{
    submitButton.disabled=false;
    submitButton.textContent="Send message";
  }
});

$("#themeToggle").addEventListener("click",()=>{
  const nextTheme=document.documentElement.dataset.theme==="dark"?"light":"dark";
  updateTheme(nextTheme,true);
});

$("#logoutButton").addEventListener("click",()=>{
  if(window.confirm("This site has no user accounts or sign-in, so there is no session to log out of. Continue browsing as a guest?")){
    toast("There is no account session to end yet.");
  }
});

const backToTop=$("#backToTop");
window.addEventListener("scroll",()=>{backToTop.hidden=window.scrollY<500},{passive:true});
backToTop.addEventListener("click",()=>window.scrollTo({top:0,behavior:"smooth"}));

init();