import React, { useEffect, useMemo, useState } from "react";
import { supabase, isConfigured } from "./supabase";
import {
  LayoutDashboard, Users, Target, Wallet, ChartNoAxesCombined, BookOpen,
  Newspaper, LogOut, Plus, ChevronRight, ShieldCheck, Menu, X, Clock3,
  CheckCircle2, AlertCircle, UserRoundPlus, Building2, RefreshCw
} from "lucide-react";

const roleNames = { member:"Участник", recruiter:"Рекрутер", team_lead:"Тимлид", squad_lead:"Сквадлид", admin:"Администратор" };
const statusNames = { pending:"На проверке", accepted:"Принят", rejected:"Не принят", in_progress:"В работе", completed:"Выполнен" };
const navItems = [
  ["dashboard","Главная",LayoutDashboard],["leads","Мои лиды",Target],["team","Команда",Users],
  ["payments","Выплаты",Wallet],["analytics","Аналитика",ChartNoAxesCombined],["academy","Обучение",BookOpen],["news","Новости",Newspaper]
];

function Status({status}) {
  const cls = status === "accepted" || status === "completed" ? "green" : status === "rejected" ? "red" : "orange";
  return <span className={`status ${cls}`}><i />{statusNames[status] || status}</span>;
}
function money(value) { return new Intl.NumberFormat("ru-RU").format(Number(value || 0)) + " ₽"; }

export default function App() {
  const [session,setSession] = useState(null);
  const [profile,setProfile] = useState(null);
  const [page,setPage] = useState("dashboard");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [mobileNav,setMobileNav] = useState(false);
  const [leads,setLeads] = useState([]);
  const [teams,setTeams] = useState([]);
  const [requests,setRequests] = useState([]);
  const [payouts,setPayouts] = useState([]);
  const [members,setMembers] = useState([]);
  const [showLead,setShowLead] = useState(false);
  const [showTeam,setShowTeam] = useState(false);
  const [authMode,setAuthMode] = useState("login");

  const role = profile?.role || "member";
  const isAdmin = role === "admin";
  const isManager = ["admin","team_lead","squad_lead"].includes(role);
  const canWork = ["recruiter","team_lead","squad_lead","admin"].includes(role);
  const title = navItems.find(x=>x[0]===page)?.[1] || "Главная";

  useEffect(() => {
    if (!isConfigured) { setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,next)=>setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) { setProfile(null); setLoading(false); return; }
    loadProfile();
  }, [session]);

  useEffect(() => {
    if (profile) loadWorkspace();
  }, [profile]);

  async function loadProfile() {
    setLoading(true); setError("");
    const {data,error} = await supabase.from("profiles").select("*").eq("id",session.user.id).single();
    if (error) setError("Не удалось загрузить профиль. Проверьте, что SQL-схема установлена.");
    else setProfile(data);
    setLoading(false);
  }

  async function loadWorkspace() {
    const [l,t,r,p,m] = await Promise.all([
      supabase.from("leads").select("*").order("created_at",{ascending:false}).limit(100),
      supabase.from("teams").select("*").order("name"),
      supabase.from("join_requests").select("*, profiles!join_requests_user_id_fkey(full_name,email), teams(name)").order("created_at",{ascending:false}),
      supabase.from("payouts").select("*").order("created_at",{ascending:false}).limit(100),
      supabase.from("profiles").select("id,full_name,email,role,team_id").order("created_at",{ascending:false}).limit(200)
    ]);
    if(l.data) setLeads(l.data); if(t.data) setTeams(t.data); if(r.data) setRequests(r.data);
    if(p.data) setPayouts(p.data); if(m.data) setMembers(m.data);
  }

  async function signIn(e) {
    e.preventDefault(); setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    const {error} = await supabase.auth.signInWithPassword({email:fd.get("email"),password:fd.get("password")});
    if(error) setError(error.message);
    setBusy(false);
  }
  async function signUp(e) {
    e.preventDefault(); setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    const {error} = await supabase.auth.signUp({email:fd.get("email"),password:fd.get("password"),options:{data:{full_name:fd.get("full_name"),telegram:fd.get("telegram")}}});
    if(error) setError(error.message);
    else setNotice("Аккаунт создан. Подтвердите email, если это потребуется, затем войдите и отправьте заявку в команду.");
    setBusy(false);
  }
  async function signOut() { await supabase.auth.signOut(); setPage("dashboard"); }
  async function submitLead(e) {
    e.preventDefault(); setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    const payload = {
      full_name:fd.get("full_name"), contact:fd.get("contact"), offer_name:fd.get("offer_name"),
      consent_confirmed:fd.get("consent")==="on", consent_at:new Date().toISOString(),
      created_by:session.user.id, team_id:profile.team_id || null, status:"pending"
    };
    const {error} = await supabase.from("leads").insert(payload);
    if(error) setError(error.message); else {setNotice("Лид отправлен на проверку.");setShowLead(false);loadWorkspace();}
    setBusy(false);
  }
  async function submitJoin(e) {
    e.preventDefault(); setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    const {error} = await supabase.from("join_requests").insert({
      user_id:session.user.id, team_id:fd.get("team_id") || null,
      requested_role:"recruiter", message:fd.get("message"), status:"pending"
    });
    if(error) setError(error.message); else {setNotice("Заявка отправлена руководству.");loadWorkspace();}
    setBusy(false);
  }
  async function reviewRequest(id,status) {
    setBusy(true); const {error} = await supabase.from("join_requests").update({status,reviewed_by:session.user.id,reviewed_at:new Date().toISOString()}).eq("id",id);
    if(error) setError(error.message); else {setNotice("Статус заявки обновлён.");loadWorkspace();}
    setBusy(false);
  }
  async function changeLeadStatus(id,status) {
    const {error} = await supabase.from("leads").update({status,reviewed_by:session.user.id,reviewed_at:new Date().toISOString()}).eq("id",id);
    if(error) setError(error.message); else {setNotice("Статус лида обновлён.");loadWorkspace();}
  }
  async function createTeam(e) {
    e.preventDefault(); const fd=new FormData(e.currentTarget);
    const {error}=await supabase.from("teams").insert({name:fd.get("name"),description:fd.get("description"),created_by:session.user.id});
    if(error)setError(error.message);else{setNotice("Команда создана.");setShowTeam(false);loadWorkspace();}
  }
  async function updateMemberRole(id,role) {
    const {error}=await supabase.from("profiles").update({role}).eq("id",id);
    if(error)setError(error.message);else{setNotice("Роль участника обновлена.");loadWorkspace();}
  }

  const myLeads = useMemo(()=>leads.filter(x=>x.created_by===session?.user?.id),[leads,session]);
  const myPayouts = useMemo(()=>payouts.filter(x=>x.user_id===session?.user?.id),[payouts,session]);
  const approvedCount = myLeads.filter(x=>x.status==="accepted"||x.status==="completed").length;
  const totalPayout = myPayouts.filter(x=>x.status==="approved"||x.status==="paid").reduce((s,x)=>s+Number(x.amount),0);

  if (!isConfigured) return <SetupScreen />;
  if (loading) return <div className="loading-screen"><div className="wordmark">STRAGG</div><span>Загружаем рабочее пространство…</span></div>;
  if (!session) return <AuthScreen mode={authMode} setMode={setAuthMode} onLogin={signIn} onSignup={signUp} busy={busy} error={error} notice={notice}/>;
  if (!profile) return <div className="loading-screen"><div className="wordmark">STRAGG</div><p>{error || "Создаём профиль…"}</p><button className="btn" onClick={loadProfile}>Повторить</button></div>;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav?"open":""}`}>
      <div className="brand"><div className="wordmark">STRAGG</div><small>AGENCY WORKSPACE</small></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav>{navItems.map(([id,label,Icon])=><button key={id} className={page===id?"active":""} onClick={()=>{setPage(id);setMobileNav(false)}}><Icon size={17}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><span className="live-dot"/> SECURE WORKSPACE<br/><small>STRAGG © 2026</small></div>
    </aside>
    {mobileNav&&<div className="scrim" onClick={()=>setMobileNav(false)}/>}
    <main className="main">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileNav(!mobileNav)}><Menu/></button><div className="breadcrumb">STRAGG <span>/</span> {title}</div><div className="userbox"><div className="avatar">{(profile.full_name||profile.email||"S")[0].toUpperCase()}</div><div><b>{profile.full_name||"Участник"}</b><small>{roleNames[role]||role}</small></div><button className="icon-btn" title="Выйти" onClick={signOut}><LogOut size={17}/></button></div></header>
      {notice&&<div className="notice success"><CheckCircle2 size={17}/>{notice}<button onClick={()=>setNotice("")}>×</button></div>}
      {error&&<div className="notice error"><AlertCircle size={17}/>{error}<button onClick={()=>setError("")}>×</button></div>}
      {page==="dashboard"&&<Dashboard profile={profile} role={role} leads={myLeads} approvedCount={approvedCount} totalPayout={totalPayout} onLead={()=>setShowLead(true)} onTeam={()=>setPage("team")} />}
      {page==="leads"&&<LeadsPage leads={myLeads} allLeads={leads} isManager={isManager} isAdmin={isAdmin} onAdd={()=>setShowLead(true)} onStatus={changeLeadStatus}/>}
      {page==="team"&&<TeamPage profile={profile} teams={teams} requests={requests} members={members} isManager={isManager} isAdmin={isAdmin} onApply={submitJoin} onReview={reviewRequest} onCreate={()=>setShowTeam(true)} onRole={updateMemberRole}/>}
      {page==="payments"&&<PaymentsPage payouts={myPayouts} total={totalPayout}/>}
      {page==="analytics"&&<AnalyticsPage leads={myLeads} approved={approvedCount}/>}
      {page==="academy"&&<AcademyPage/>}
      {page==="news"&&<NewsPage/>}
    </main>
    {showLead&&<Modal title="Добавить лида" close={()=>setShowLead(false)}><form onSubmit={submitLead} className="form"><p className="muted small-text">Перед передачей контакта обязательно получите согласие человека. Не обещайте вознаграждение, пока не подтверждены условия конкретного оффера.</p><label>Имя лида<input name="full_name" required placeholder="Имя и фамилия"/></label><label>Контакт<input name="contact" required placeholder="@telegram или телефон"/></label><label>Оффер<input name="offer_name" required defaultValue="Открытие ИП"/></label><label className="check"><input type="checkbox" name="consent" required/> Человек согласился на передачу своих контактных данных</label><button className="btn primary" disabled={busy}>Отправить на проверку</button></form></Modal>}
    {showTeam&&<Modal title="Создать команду" close={()=>setShowTeam(false)}><form onSubmit={createTeam} className="form"><label>Название команды<input name="name" required/></label><label>Описание<input name="description"/></label><button className="btn primary">Создать команду</button></form></Modal>}
  </div>;
}

function SetupScreen(){return <div className="setup"><div className="wordmark">STRAGG</div><p className="eyebrow">AGENCY WORKSPACE / INITIAL SETUP</p><h1>Подключите базу данных</h1><p>Проект подготовлен для Supabase. Чтобы включить регистрацию, авторизацию и хранение данных, создайте проект Supabase и добавьте URL и публичный anon key в файл <code>.env</code>.</p><div className="setup-steps"><div><b>01</b><span>Создайте проект в Supabase</span></div><div><b>02</b><span>Выполните SQL из <code>supabase/schema.sql</code></span></div><div><b>03</b><span>Скопируйте <code>.env.example</code> в <code>.env</code> и заполните ключи</span></div><div><b>04</b><span>Запустите <code>npm install</code> и <code>npm run dev</code></span></div></div><a className="btn primary" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Открыть Supabase ↗</a></div>}

function AuthScreen({mode,setMode,onLogin,onSignup,busy,error,notice}){return <div className="auth-page"><div className="auth-card"><div className="auth-logo"><div className="wordmark">STRAGG</div><small>AGENCY WORKSPACE</small></div><div className="auth-switch"><button className={mode==="login"?"selected":""} onClick={()=>setMode("login")}>Вход</button><button className={mode==="signup"?"selected":""} onClick={()=>setMode("signup")}>Регистрация</button></div>{mode==="login"?<form className="form" onSubmit={onLogin}><h1>С возвращением</h1><p className="muted">Войдите в рабочее пространство агентства.</p><label>Email<input type="email" name="email" required placeholder="you@example.com"/></label><label>Пароль<input type="password" name="password" required minLength="6"/></label><button className="btn primary" disabled={busy}>Войти в STRAGG</button></form>:<form className="form" onSubmit={onSignup}><h1>Создать аккаунт</h1><p className="muted">Регистрация открыта. Роль и команда назначаются руководством.</p><label>Имя и фамилия<input name="full_name" required placeholder="Как к вам обращаться"/></label><label>Email<input type="email" name="email" required placeholder="you@example.com"/></label><label>Telegram<input name="telegram" required placeholder="@username"/></label><label>Пароль<input type="password" name="password" required minLength="8" placeholder="Минимум 8 символов"/></label><button className="btn primary" disabled={busy}>Зарегистрироваться</button></form>}{error&&<div className="notice error">{error}</div>}{notice&&<div className="notice success">{notice}</div>}<div className="auth-foot">Продолжая, вы соглашаетесь соблюдать правила агентства и бережно обращаться с данными лидов.</div></div></div>}

function Dashboard({profile,role,leads,approvedCount,totalPayout,onLead,onTeam}){const first=(profile.full_name||"участник").split(" ")[0];return <><div className="page-heading"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Добро пожаловать, {first}.</h1><p className="muted">Ваша работа и результаты в одном пространстве.</p></div><button className="btn primary" onClick={onLead}><Plus size={16}/> Добавить лида</button></div><div className="hero"><div><span className="eyebrow orange-text">STRAGG / PERFORMANCE</span><h2>Работай. Развивайся.<br/>Расти вместе с STRAGG.</h2><p>Добавляй лидов, следи за статусами и развивайся вместе с командой.</p><button className="btn ghost" onClick={onTeam}>Моя команда <ChevronRight size={16}/></button></div><div className="bank-card"><div className="bank-card-top"><b>STRAGG</b><span>MEMBER CARD</span></div><div className="chip"/><div className="card-number">•••• &nbsp; •••• &nbsp; •••• &nbsp; 2048</div><div className="card-bottom"><span>AGENCY WORKSPACE</span><span>STRAGG</span></div></div></div><div className="stats-grid"><Metric label="Мои лиды" value={leads.length} note="Всего передано" icon={Target}/><Metric label="Принятые" value={approvedCount} note="Подтверждено" icon={CheckCircle2}/><Metric label="На проверке" value={leads.filter(x=>x.status==="pending").length} note="Ожидают проверки" icon={Clock3}/><Metric label="Начислено" value={totalPayout?money(totalPayout):"—"} note="По подтверждённым выплатам" icon={Wallet}/></div><div className="lower-grid"><div className="surface"><SectionTitle>Последние лиды</SectionTitle>{leads.slice(0,4).length?leads.slice(0,4).map(x=><div className="list-row" key={x.id}><div><b>{x.full_name}</b><small>{x.offer_name}</small></div><Status status={x.status}/></div>):<Empty text="Пока нет лидов" detail="Добавьте первого лида, чтобы начать работу."/></div><div className="surface"><SectionTitle>Следующий шаг</SectionTitle><div className="next-step"><div className="step-icon"><UserRoundPlus/></div><b>Подключитесь к команде</b><p>Отправьте заявку на вступление. Руководитель рассмотрит её и назначит команду.</p><button className="btn secondary" onClick={onTeam}>Открыть команду</button></div></div></div></>}
function Metric({label,value,note,icon:Icon}){return <div className="metric-card"><div className="metric-head">{label}<Icon size={17}/></div><strong>{value}</strong><small>{note}</small></div>}
function SectionTitle({children,extra}){return <div className="section-title"><h3>{children}</h3>{extra}</div>}
function Empty({text,detail}){return <div className="empty"><b>{text}</b><span>{detail}</span></div>}
function LeadsPage({leads,allLeads,isManager,isAdmin,onAdd,onStatus}){const list=isManager?allLeads:leads;return <><div className="page-heading"><div><p className="eyebrow">PIPELINE</p><h1>Лиды</h1><p className="muted">Контакты, переданные в работу, и их текущие статусы.</p></div><button className="btn primary" onClick={onAdd}><Plus size={16}/> Добавить лида</button></div><div className="surface"><div className="table-scroll"><table><thead><tr><th>Лид</th><th>Оффер</th><th>Дата</th><th>Статус</th>{isManager&&<th>Изменить статус</th>}</tr></thead><tbody>{list.map(l=><tr key={l.id}><td><b>{l.full_name}</b><small>{l.contact}</small></td><td>{l.offer_name}</td><td>{new Date(l.created_at).toLocaleDateString("ru-RU")}</td><td><Status status={l.status}/></td>{isManager&&<td><select value={l.status} onChange={e=>onStatus(l.id,e.target.value)}><option value="pending">На проверке</option><option value="accepted">Принят</option><option value="in_progress">В работе</option><option value="completed">Выполнен</option><option value="rejected">Не принят</option></select></td>}</tr>)}</tbody></table></div>{!list.length&&<Empty text="Лидов пока нет" detail="Здесь появятся лиды, которые вы добавите."/ >}</div></>}
function TeamPage({profile,teams,requests,members,isManager,isAdmin,onApply,onReview,onCreate,onRole}){const mine=requests.find(r=>r.user_id===profile.id);return <><div className="page-heading"><div><p className="eyebrow">PEOPLE & STRUCTURE</p><h1>Команда</h1><p className="muted">Вступление, структура и управление участниками.</p></div>{isAdmin&&<button className="btn primary" onClick={onCreate}><Plus size={16}/> Создать команду</button>}</div>{!isManager&&<div className="surface apply-card"><div className="step-icon"><Users/></div><div><h3>Вступить в команду STRAGG</h3><p className="muted">Регистрация открыта. Отправьте заявку — руководитель подтвердит вступление и назначит роль.</p>{mine?<Status status={mine.status==="approved"?"accepted":mine.status==="rejected"?"rejected":"pending"}/>:<form className="inline-form" onSubmit={onApply}><select name="team_id"><option value="">Пока не выбрал команду</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><input name="message" placeholder="Сообщение руководителю (необязательно)"/><button className="btn primary">Отправить заявку</button></form>}</div></div>}
{isManager&&<><div className="surface"><SectionTitle>Заявки на вступление</SectionTitle>{requests.filter(r=>r.status==="pending").map(r=><div className="list-row" key={r.id}><div><b>{r.profiles?.full_name||r.profiles?.email}</b><small>{r.profiles?.email} · {r.teams?.name||"Команда не выбрана"}</small></div><div className="row-actions"><button className="btn tiny" onClick={()=>onReview(r.id,"rejected")}>Отклонить</button><button className="btn primary tiny" onClick={()=>onReview(r.id,"approved")}>Одобрить</button></div></div>)}{!requests.some(r=>r.status==="pending")&&<Empty text="Новых заявок нет" detail="Новые заявки появятся здесь."/ >}</div><div className="surface section-gap"><SectionTitle>Участники</SectionTitle>{members.map(m=><div className="list-row" key={m.id}><div><b>{m.full_name||m.email}</b><small>{m.email}</small></div>{isAdmin?<select value={m.role} onChange={e=>onRole(m.id,e.target.value)}><option value="member">Участник</option><option value="recruiter">Рекрутер</option><option value="team_lead">Тимлид</option><option value="squad_lead">Сквадлид</option><option value="admin">Администратор</option></select>:<Status status="accepted"/>}</div>)}</div><div className="surface section-gap"><SectionTitle>Команды</SectionTitle>{teams.map(t=><div className="list-row" key={t.id}><b>{t.name}</b><small>{t.description}</small></div>)}{!teams.length&&<Empty text="Команды ещё не созданы" detail="Администратор может создать первую команду."/ >}</div></>}</>}
function PaymentsPage({payouts,total}){return <><div className="page-heading"><div><p className="eyebrow">FINANCE</p><h1>Выплаты</h1><p className="muted">Начисления и история подтверждённых выплат.</p></div></div><div className="stats-grid"><Metric label="Подтверждено" value={money(total)} note="Одобрено или выплачено" icon={Wallet}/><Metric label="Операций" value={payouts.length} note="Всего записей" icon={ChartNoAxesCombined}/></div><div className="surface section-gap"><SectionTitle>История выплат</SectionTitle>{payouts.map(p=><div className="list-row" key={p.id}><div><b>{p.description||"Начисление по офферу"}</b><small>{new Date(p.created_at).toLocaleDateString("ru-RU")}</small></div><div className="amount">{money(p.amount)}<small>{p.status}</small></div></div>)}{!payouts.length&&<Empty text="Пока нет начислений" detail="Подтверждённые начисления появятся здесь."/ >}</div></>}
function AnalyticsPage({leads,approved}){return <><div className="page-heading"><div><p className="eyebrow">PERFORMANCE</p><h1>Аналитика</h1><p className="muted">Ваши показатели на основе данных платформы.</p></div></div><div className="stats-grid"><Metric label="Всего лидов" value={leads.length} note="Передано" icon={Target}/><Metric label="Принято" value={approved} note="Подтверждено" icon={CheckCircle2}/><Metric label="Конверсия" value={leads.length?Math.round(approved/leads.length*100)+"%":"—"} note="Принятые от всех лидов" icon={ChartNoAxesCombined}/></div></>}
function AcademyPage(){return <><div className="page-heading"><div><p className="eyebrow">KNOWLEDGE BASE</p><h1>Обучение</h1><p className="muted">Материалы и правила работы STRAGG.</p></div></div><div className="content-grid">{[["01 / START","Старт в STRAGG","Роли, структура агентства и рабочий процесс."],["02 / LEADS","Работа с лидами","Поиск, первое общение, согласие и передача контакта."],["03 / OFFERS","Работа с офферами","Как понятно и честно объяснять условия."],["04 / RULES","Правила агентства","Качество лидов, коммуникация и выплаты."]].map(x=><div className="surface lesson" key={x[0]}><span className="eyebrow orange-text">{x[0]}</span><h3>{x[1]}</h3><p>{x[2]}</p><span className="muted small-text">Материал скоро появится</span></div>)}</div></>}
function NewsPage(){return <><div className="page-heading"><div><p className="eyebrow">UPDATES</p><h1>Новости STRAGG</h1><p className="muted">Объявления и обновления агентства.</p></div></div><div className="surface"><span className="eyebrow orange-text">WELCOME</span><h2>Добро пожаловать в STRAGG Workspace</h2><p className="muted">Здесь будут появляться важные новости, изменения офферов и объявления руководства.</p></div></>}
function Modal({title,close,children}){return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={close}><X/></button></div>{children}</div></div>}
