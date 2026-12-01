/* Painel de Serviços — app (celular e PC). Serviço → subtópico → item. Login Google uma vez → sessão de 180 dias. */
(function () {
  'use strict';
  var CFG = window.PS_CFG || {};
  var DEMO = /[?&]demo\b/.test(location.search);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var st = { abertos: {}, d: null, filtro: 'Em andamento', busca: '', view: 'servicos', ocupado: false, edServ: null, edTar: null, valorId: null };
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  /* ---------- utilitários ---------- */
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var brl = function (n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var dataBR = function (iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; };
  var dataCurta = function (iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; };
  var hojeISO = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var num = function (s) { s = String(s || '').replace(/[^\d.,]/g, ''); if (!s) return null; if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); var n = Number(s); return isNaN(n) || n <= 0 ? null : n; };
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var aberto = function (s) { return s.situacao !== 'Concluído' && s.situacao !== 'Cancelado'; };
  var diasAte = function (iso) { if (!iso) return null; var h = new Date(); h.setHours(0, 0, 0, 0); return Math.round((new Date(iso + 'T00:00:00') - h) / 864e5); };
  var tom = function (d) { return d == null ? '' : d < 0 ? 'bad' : d <= 7 ? 'warn' : ''; };
  var diasTxt = function (d) { return d < 0 ? (-d === 1 ? '1 dia de atraso' : -d + ' dias de atraso') : d === 0 ? 'vence hoje' : d === 1 ? 'vence amanhã' : 'em ' + d + ' dias'; };
  var mesNome = function (ym) { var p = ym.split('-'); return MESES[Number(p[1]) - 1] + ' de ' + p[0]; };
  var somaMes = function (ym, n) { var p = ym.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  function toast(msg, erro) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast on' + (erro ? ' err' : '');
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = 'toast'; }, erro ? 6000 : 3200);
  }

  /* ---------- login: Google uma vez, depois sessão salva ---------- */
  var SK = 'ps-sessao', CACHE = 'ps-dados', cliente = null;
  try { localStorage.removeItem('ps-token'); } catch (e) {}
  function lerSessao() { try { return JSON.parse(localStorage.getItem(SK) || 'null'); } catch (e) { return null; } }
  function entrar() {
    if (!window.google || !google.accounts) { toast('Carregando o login do Google. Tente de novo em instantes.', true); return; }
    if (!cliente) cliente = google.accounts.oauth2.initTokenClient({
      client_id: CFG.clientId, scope: 'openid email',
      callback: function (r) {
        if (!r || !r.access_token) return toast('Login cancelado.', true);
        ocupado(true);
        fetch(CFG.api, { method: 'POST', body: JSON.stringify({ rota: 'login', accessToken: r.access_token }) })
          .then(function (x) { return x.json(); })
          .then(function (v) {
            if (!v.ok) { telaLogin('Esta conta não tem acesso. Entre com a conta liberada para a planilha.'); return; }
            localStorage.setItem(SK, JSON.stringify({ sessao: v.sessao, email: v.conta }));
            $('#login').hidden = true; conta(); receber(v);
          })
          .catch(function () { toast('Não consegui falar com a planilha. Confira a internet.', true); })
          .finally(function () { ocupado(false); });
      },
      error_callback: function (e) { toast('Login não concluído (' + (e && e.type || 'erro') + ').', true); }
    });
    cliente.requestAccessToken({ prompt: 'select_account' });
  }
  function sair() {
    var s = lerSessao();
    if (s && !DEMO) fetch(CFG.api, { method: 'POST', body: JSON.stringify({ rota: 'sair', sessao: s.sessao }) }).catch(function () {});
    localStorage.removeItem(SK); localStorage.removeItem(CACHE); setTimeout(function () { location.reload(); }, 300);
  }
  function conta() { var s = lerSessao(); $('#conta-txt').textContent = s && s.email ? 'Sair (' + s.email.split('@')[0] + ')' : 'Sair'; }
  function telaLogin(msg) { if (msg) $('#login-msg').textContent = msg; $('#login').hidden = false; }

  /* ---------- API ---------- */
  function receber(v) { if (v && v.servicos) { st.d = v; try { localStorage.setItem(CACHE, JSON.stringify(v)); } catch (e) {} render(); } }
  function api(body) {
    if (DEMO) return demoApi(body);
    var s = lerSessao();
    if (!s) { telaLogin(); return Promise.reject(new Error('sem login')); }
    ocupado(true);
    return fetch(CFG.api, { method: 'POST', body: JSON.stringify(Object.assign({}, body, { sessao: s.sessao })) })
      .then(function (r) { return r.json(); })
      .then(function (v) {
        if (v && v.error === 'UNAUTHORIZED') { localStorage.removeItem(SK); telaLogin('Seu acesso expirou. Entre de novo com o Google.'); throw new Error('sem login'); }
        if (!v || !v.ok) throw new Error(v && v.error || 'A planilha respondeu de forma inesperada.');
        receber(v); return v;
      })
      .catch(function (e) {
        if (e.message !== 'sem login') toast(e.message === 'Failed to fetch' ? 'Sem conexão com a planilha. Toque em Atualizar quando a internet voltar.' : '✖ ' + e.message, true);
        render(); throw e;
      })
      .finally(function () { ocupado(false); });
  }
  function ocupado(on) {
    st.ocupado = on;
    ['#btn-sync', '#m-sync'].forEach(function (q) { $(q).classList.toggle('spin', on); });
    $('#sync-state').textContent = on ? 'Sincronizando…' : st.d ? 'Atualizado às ' + new Date(st.d.geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Atualizar';
  }
  function carregar() { return api({ rota: 'dados' }).catch(function () {}); }
  function acao(body, marcar) {
    if (marcar) $$('[data-card="' + marcar + '"]').forEach(function (el) { el.classList.add('pend'); });
    return api(Object.assign({ rota: 'acao' }, body)).then(function (v) {
      if (v.msg) toast(v.msg.replace(/^✔\s*/, ''), /^✖/.test(v.msg));
      if (v.precisaValor) pedirValor(v.precisaValor);
      return v;
    });
  }

  /* ---------- modelo ---------- */
  function servico(id) { return st.d.servicos.find(function (s) { return s.id === id; }); }
  function tarefa(id) { return st.d.tarefas.find(function (t) { return t.id === id; }); }
  function subtopicos(sid) { var ts = st.d.tarefas.filter(function (t) { return t.servico === sid; }); return ts.filter(function (t) { return !t.pai || !ts.some(function (p) { return p.id === t.pai; }); }); }
  function itens(tid) { return st.d.tarefas.filter(function (t) { return t.pai === tid; }); }
  function parcelasDe(sid) { return (st.d.parcelas || []).filter(function (p) { return p.servico === sid; }); }
  function totalDe(s) { var ps = parcelasDe(s.id); return s.valor != null ? s.valor : ps.length ? ps.reduce(function (a, p) { return a + (p.valor || 0); }, 0) : null; }
  function recebidoDe(s) { return parcelasDe(s.id).filter(function (p) { return p.pagoEm; }).reduce(function (a, p) { return a + (p.valor || 0); }, 0); }
  function diasT(t) { return t.dias != null ? t.dias : diasAte(t.prazo); }
  function prazoEfetivo(s) {
    var best = s.prazo ? { dias: s.dias != null ? s.dias : diasAte(s.prazo), prazo: s.prazo, origem: '' } : null;
    if (!aberto(s)) return best;
    st.d.tarefas.forEach(function (t) { var d = diasT(t); if (t.servico === s.id && t.situacao !== 'Concluída' && d != null && (!best || d < best.dias)) best = { dias: d, prazo: t.prazo, origem: t.desc }; });
    return best;
  }
  var semValor = function (s) { return s.situacao === 'Concluído' && s.valor == null && s.pagamento !== 'Sem pagamento' && !parcelasDe(s.id).length; };
  var aguardandoCliente = function (s) { return s.situacao === 'Concluído' && s.valor != null && s.pagamento !== 'Pago' && s.pagamento !== 'Sem pagamento' && !s.pagoEm; };
  function pagoEm(s) { return s.pagoEm || (s.pagamento === 'Pago' ? s.concluido : ''); }

  /* ---------- render ---------- */
  var FILTROS = {
    'Em andamento': aberto,
    'Aguardando': function (s) { return /^Aguardando/.test(s.situacao); },
    'Na fila': function (s) { return s.situacao === 'Na fila'; },
    'Paralisados': function (s) { return s.situacao === 'Paralisado'; },
    'Concluídos': function (s) { return s.situacao === 'Concluído'; },
    'Todos': function () { return true; }
  };
  function render() {
    if (!st.d) return;
    $('#hoje').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    renderMetricas(); renderFiltros(); renderLista(); renderFinanceiro();
    ocupado(st.ocupado);
  }
  function renderMetricas() {
    var ab = st.d.servicos.filter(aberto), pe = ab.map(prazoEfetivo);
    var venc = pe.filter(function (p) { return p && p.dias < 0; }).length, sem = pe.filter(function (p) { return p && p.dias >= 0 && p.dias <= 7; }).length;
    var aguard = ab.filter(function (s) { return /^Aguardando/.test(s.situacao); }).length;
    var m = [
      ['Ativos', ab.length, ab.filter(function (s) { return s.situacao === 'Em andamento'; }).length + ' em execução', 'pri', 'Em andamento'],
      ['Prazo vencido', venc, venc ? 'resolver já' : 'nenhum', venc ? 'bad' : 'zero', 'Em andamento'],
      ['Vencem em 7 dias', sem, sem ? 'esta semana' : 'nenhum', sem ? 'warn' : 'zero', 'Em andamento'],
      ['Aguardando', aguard, 'cliente ou órgão', aguard ? '' : 'zero', 'Aguardando']
    ];
    $('#metrics').innerHTML = m.map(function (x) { return '<button class="metric ' + x[3] + '" data-filtro="' + x[4] + '"><span>' + x[0] + '</span><b>' + x[1] + '</b><small>' + x[2] + '</small></button>'; }).join('');
  }
  function renderFiltros() {
    $('#filtros').innerHTML = Object.keys(FILTROS).map(function (f) {
      var n = st.d.servicos.filter(FILTROS[f]).length;
      if (!n && f !== st.filtro && f !== 'Em andamento' && f !== 'Todos') return '';
      return '<button role="tab" aria-selected="' + (f === st.filtro) + '" class="chip' + (f === st.filtro ? ' on' : '') + '" data-filtro="' + f + '">' + f + ' <em>' + n + '</em></button>';
    }).join('');
  }
  // 1º prazo mais próximo; 2º há mais tempo em andamento (entrada mais antiga)
  function ordenar(a, b) {
    var x = a.p ? a.p.dias : 1e9, y = b.p ? b.p.dias : 1e9;
    if (x !== y) return x - y;
    var ea = a.s.entrada || '9999', eb = b.s.entrada || '9999';
    if (ea !== eb) return ea < eb ? -1 : 1;
    return String(a.s.servico).localeCompare(b.s.servico);
  }
  function renderLista() {
    var q = norm(st.busca);
    var L = st.d.servicos.filter(FILTROS[st.filtro]).filter(function (s) { return !q || norm(s.cliente + ' ' + s.servico).indexOf(q) >= 0; })
      .map(function (s) { return { s: s, p: prazoEfetivo(s) }; }).sort(ordenar);
    if (!L.length) { $('#lista').innerHTML = '<div class="vazio">Nenhum serviço aqui. Troque o filtro ou toque em <b>+</b> para criar.</div>'; return; }
    var ordem = ['Prazo vencido', 'Vencem em 7 dias', 'Com prazo', 'Sem prazo'], g = {};
    L.forEach(function (o) {
      var k = !aberto(o.s) ? o.s.situacao + 's' : !o.p ? 'Sem prazo' : o.p.dias < 0 ? 'Prazo vencido' : o.p.dias <= 7 ? 'Vencem em 7 dias' : 'Com prazo';
      (g[k] = g[k] || []).push(o);
    });
    var chaves = ordem.filter(function (k) { return g[k]; }).concat(Object.keys(g).filter(function (k) { return ordem.indexOf(k) < 0; }));
    $('#lista').innerHTML = chaves.map(function (k) {
      return '<h3 class="grupo' + (k === 'Prazo vencido' ? ' bad' : k === 'Vencem em 7 dias' ? ' warn' : '') + '">' + esc(k) + ' <i>' + g[k].length + '</i></h3>' + g[k].map(cartao).join('');
    }).join('');
  }
  function cartao(o) {
    var s = o.s, p = o.p, fim = s.situacao === 'Concluído', aberto_ = !!st.abertos[s.id];
    var linha = [esc(s.cliente)];
    if (s.situacao !== 'Em andamento') linha.push('<span class="status' + (fim ? ' ok' : /^Aguardando/.test(s.situacao) ? '' : ' idle') + '">' + esc(s.situacao) + '</span>');
    if (!fim) linha.push(p ? '<span class="pz ' + tom(p.dias) + '">' + dataCurta(p.prazo) + ' · ' + diasTxt(p.dias) + '</span>' : '<span>sem prazo</span>');
    else linha.push('<span>concluído ' + dataCurta(s.concluido) + '</span>');
    var total = totalDe(s), rec = recebidoDe(s), n = parcelasDe(s.id).length, sub;
    if (s.pagamento === 'Sem pagamento') sub = '<small>sem cobrança</small>';
    else if (total == null) sub = fim ? '<small class="warn">informar valor</small>' : '<small>a definir</small>';
    else if (rec >= total && rec > 0) sub = '<small class="ok">pago</small>';
    else if (rec > 0) sub = '<small class="warn">' + brl(rec) + ' recebido</small>';
    else sub = '<small>' + (n > 1 ? n + ' parcelas' : 'a receber') + '</small>';
    return '<article class="card' + (fim ? ' feito' : '') + (aberto_ ? ' open' : '') + (!fim && p && p.dias < 0 ? ' bad' : '') + '" data-card="' + esc(s.id) + '">' +
      '<div class="card-top">' +
        '<button class="ck' + (fim ? ' on' : '') + '" data-ck-serv="' + esc(s.id) + '" aria-label="' + (fim ? 'Reabrir ' : 'Concluir ') + esc(s.servico) + '"><svg class="ico"><use href="#i-check"/></svg></button>' +
        '<button class="c-body" data-toggle="' + esc(s.id) + '" aria-expanded="' + aberto_ + '"><span class="c-title">' + esc(s.servico) + '</span><span class="c-line">' + linha.join('<span aria-hidden="true">·</span>') + '</span></button>' +
        '<div class="c-val"><b>' + (total != null ? brl(total) : '—') + '</b>' + sub + '</div>' +
        '<button class="chev" data-toggle="' + esc(s.id) + '" aria-label="' + (aberto_ ? 'Recolher' : 'Expandir') + '"><svg class="ico"><use href="#i-chev"/></svg></button>' +
      '</div>' + (aberto_ ? detalhe(s) : '') +
    '</article>';
  }
  function detalhe(s) {
    var subs = subtopicos(s.id), todos = st.d.tarefas.filter(function (t) { return t.servico === s.id; }), feitos = todos.filter(function (t) { return t.situacao === 'Concluída'; }).length;
    var ps = parcelasDe(s.id), total = totalDe(s), rec = recebidoDe(s);
    var pag = s.pagamento === 'Sem pagamento' ? '<p class="nada">Serviço sem cobrança.</p>'
      : (total ? '<div class="pg-resumo"><span><b>' + brl(rec) + '</b> recebido</span><span>de ' + brl(total) + '</span></div><div class="barra"><i style="width:' + Math.min(100, Math.round(rec / total * 100)) + '%"></i></div>' : '') +
        (ps.length ? ps.map(function (p) {
          var d = p.pagoEm ? null : diasAte(p.venc);
          var info = p.pagoEm ? 'pago em ' + dataBR(p.pagoEm) : p.venc ? 'vence ' + dataBR(p.venc) + (d != null && d < 0 ? ' · atrasada' : '') : 'sem data';
          return '<div class="pc' + (p.pagoEm ? ' pago' : '') + '" data-card="' + esc(p.id) + '"><button class="ck' + (p.pagoEm ? ' on' : '') + '" data-pc="' + esc(p.id) + '" aria-label="' + (p.pagoEm ? 'Desmarcar ' : 'Marcar como paga ') + esc(p.desc) + '"><svg class="ico"><use href="#i-check"/></svg></button>' +
            '<span><b>' + esc(p.desc) + '</b><small class="' + (d != null && d < 0 ? 'bad' : '') + '">' + info + '</small></span><b>' + brl(p.valor) + '</b></div>';
        }).join('') : '<p class="nada">' + (total ? 'Sem parcelas definidas.' : 'Valor e forma de pagamento ainda não definidos.') + '</p>');
    return '<div class="c-exp">' +
      '<section class="c-sec"><h4>Subtópicos' + (todos.length ? ' <i>' + feitos + '/' + todos.length + ' concluídos</i>' : '') + '</h4>' +
        (subs.length ? subs.map(function (t) { return linhaTopico(t, false) + itens(t.id).map(function (i) { return linhaTopico(i, true); }).join(''); }).join('') : '<p class="nada">Nenhum subtópico ainda.</p>') +
        '<button class="add-line" data-novo-sub="' + esc(s.id) + '"><svg class="ico"><use href="#i-plus"/></svg>Adicionar subtópico</button></section>' +
      '<section class="c-sec"><h4>Pagamento</h4>' + pag +
        (s.pagamento !== 'Sem pagamento' ? '<button class="add-line" data-plano="' + esc(s.id) + '"><svg class="ico"><use href="#i-money"/></svg>' + (ps.length ? 'Editar plano de pagamento' : 'Definir plano de pagamento') + '</button>' : '') + '</section>' +
      '<div class="c-actions"><button class="btn btn-ghost" data-editar="' + esc(s.id) + '">Editar serviço</button><button class="btn btn-danger-ghost" data-excluir="' + esc(s.id) + '">Excluir</button></div>' +
    '</div>';
  }
  function linhaTopico(t, item) {
    var feita = t.situacao === 'Concluída', d = diasT(t), meta = [];
    if (!feita && t.situacao !== 'A fazer') meta.push(esc(t.situacao));
    if (t.prazo) meta.push(dataCurta(t.prazo) + (!feita && d != null ? ' · ' + diasTxt(d) : ''));
    return '<div class="st' + (item ? ' item' : '') + (feita ? ' feito' : '') + '" data-card="' + esc(t.id) + '">' +
      '<button class="ck' + (feita ? ' on' : '') + '" data-ck-tar="' + esc(t.id) + '" aria-label="' + (feita ? 'Reabrir ' : 'Concluir ') + esc(t.desc) + '"><svg class="ico"><use href="#i-check"/></svg></button>' +
      '<div class="st-txt" data-ed-tar="' + esc(t.id) + '"><b>' + esc(t.desc) + '</b>' + (meta.length ? '<small class="' + (feita ? '' : tom(d)) + '">' + meta.join(' · ') + '</small>' : '') + '</div>' +
      (item ? '<span></span>' : '<button class="icon-btn" data-novo-item="' + esc(t.id) + '" aria-label="Novo item em ' + esc(t.desc) + '"><svg class="ico"><use href="#i-plus"/></svg></button>') +
    '</div>';
  }

  /* ---------- financeiro: comissão por parcela paga (recebida no mês seguinte ao pagamento) ---------- */
  function renderFinanceiro() {
    var S = st.d.servicos, pct = st.d.pct, ab = S.filter(aberto), PS = st.d.parcelas || [], meses = {};
    var nome = function (p) { return servico(p.servico) || { servico: p.servico, cliente: '' }; };
    PS.forEach(function (p) { if (!p.pagoEm) return; var ym = somaMes(p.pagoEm.slice(0, 7), 1); (meses[ym] = meses[ym] || []).push(p); });
    var com = function (p) { return (p.valor || 0) * pct; };
    var total = function (l) { return l.reduce(function (a, p) { return a + com(p); }, 0); };
    var agoraYM = hojeISO().slice(0, 7), proxYM = somaMes(agoraYM, 1);
    var abertas = PS.filter(function (p) { var s = servico(p.servico); return !p.pagoEm && s && s.pagamento !== 'Sem pagamento'; }).sort(function (a, b) { return (a.venc || '9999') < (b.venc || '9999') ? -1 : 1; });
    var semV = S.filter(semValor);
    var aReceber = Object.keys(meses).reduce(function (a, k) { return a + total(meses[k].filter(function (p) { return !p.comissaoEm; })); }, 0);
    var carteira = ab.reduce(function (a, s) { return a + Math.max(0, (totalDe(s) || 0) - recebidoDe(s)); }, 0);
    $('#fin-sub').textContent = 'Comissão de ' + Math.round(pct * 100) + '% sobre cada parcela paga pelo cliente, recebida no mês seguinte.';
    $('#fin-metrics').innerHTML = [
      ['Comissão a receber', brl(aReceber), 'ainda não paga a você', 'pri'],
      ['Mês que vem', brl(total(meses[proxYM] || [])), mesNome(proxYM), ''],
      ['Clientes devendo', brl(abertas.reduce(function (a, p) { return a + (p.valor || 0); }, 0)), abertas.length + ' parcela(s) em aberto', abertas.length ? 'warn' : 'zero'],
      ['Carteira a receber', brl(carteira), 'comissão prevista ' + brl(carteira * pct), '']
    ].map(function (x) { return '<div class="metric ' + x[3] + '"><span>' + x[0] + '</span><b>' + x[1] + '</b><small>' + esc(x[2]) + '</small></div>'; }).join('');

    var chaves = Object.keys(meses).sort().reverse();
    $('#meses').innerHTML = chaves.length ? chaves.map(function (ym) {
      var l = meses[ym], pagas = l.filter(function (p) { return p.comissaoEm; }), tudo = pagas.length === l.length;
      var status = tudo ? '<span class="tag ok"><svg class="ico"><use href="#i-check"/></svg>Paga em ' + dataBR(pagas.map(function (p) { return p.comissaoEm; }).sort().pop()) + '</span>'
        : pagas.length ? '<span class="tag warn">' + pagas.length + ' de ' + l.length + ' pagas</span>' : '<span class="tag ' + (ym <= agoraYM ? 'warn' : 'plain') + '">' + (ym < agoraYM ? 'Atrasada' : ym === agoraYM ? 'A receber este mês' : 'Prevista') + '</span>';
      var botao = tudo ? '<button class="btn btn-ghost btn-sm" data-com="' + l.map(function (p) { return p.id; }).join(',') + '" data-desfazer="1">Desfazer</button>'
        : '<button class="btn btn-primary btn-sm" data-com="' + l.filter(function (p) { return !p.comissaoEm; }).map(function (p) { return p.id; }).join(',') + '"><svg class="ico"><use href="#i-check"/></svg>Marcar como paga</button>';
      return '<div class="mes' + (ym === agoraYM && !tudo ? ' atual' : '') + '">' +
        '<div class="mes-top"><div><h3>' + mesNome(ym).replace(/^./, function (c) { return c.toUpperCase(); }) + '</h3><p>Pagamentos recebidos em ' + mesNome(somaMes(ym, -1)) + ' · ' + l.length + ' parcela' + (l.length > 1 ? 's' : '') + '</p></div>' +
        '<div class="mes-total">' + brl(total(l)) + '</div></div>' +
        '<div class="mes-acao">' + status + botao + '</div>' +
        '<details><summary>Ver detalhes</summary>' + l.map(function (p) { var s = nome(p);
          return '<div class="linha-fin"><div>' + esc(s.servico) + '<small>' + esc(s.cliente) + ' · ' + esc(p.desc) + ' de ' + brl(p.valor) + ' paga em ' + dataBR(p.pagoEm) + '</small></div><b>' + brl(com(p)) + '</b></div>';
        }).join('') + '</details></div>';
    }).join('') : '<div class="vazio">Nenhuma comissão ainda. Ela aparece aqui quando o cliente pagar uma parcela.</div>';

    $('#pendentes').innerHTML = (abertas.length || semV.length) ? abertas.map(function (p) {
      var s = nome(p), d = diasAte(p.venc);
      return '<div class="pend-it"><div><b>' + esc(s.servico) + ' · ' + esc(p.desc) + '</b><small>' + esc(s.cliente) + ' · ' + brl(p.valor) + (p.venc ? ' · vence ' + dataBR(p.venc) + (d < 0 ? ' (atrasada)' : '') : ' · sem data') + '</small></div>' +
        '<button class="btn btn-soft btn-sm" data-pc="' + esc(p.id) + '">Recebi</button></div>';
    }).join('') + semV.map(function (s) {
      return '<div class="pend-it"><div><b>' + esc(s.servico) + '</b><small>' + esc(s.cliente) + ' · concluído sem valor</small></div><button class="btn btn-soft btn-sm" data-plano="' + esc(s.id) + '">Definir</button></div>';
    }).join('') : '<div class="vazio">Nenhum cliente devendo.</div>';
  }

  /* ---------- menu ⋯ ---------- */
  function abrirMenu(btn, itens) {
    var m = $('#menu');
    m.innerHTML = itens.map(function (i) { return i === '-' ? '<hr>' : '<button data-m="' + i[0] + '" class="' + (i[2] || '') + '">' + esc(i[1]) + '</button>'; }).join('');
    m.hidden = false;
    var r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    m.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
    m.onclick = function (e) { var b = e.target.closest('[data-m]'); if (!b) return; fecharMenu(); menuAcao[b.dataset.m](); };
  }
  function fecharMenu() { $('#menu').hidden = true; }
  var menuAcao = {};
  function menuServico(btn, id) {
    var s = servico(id);
    menuAcao = {
      editar: function () { abrirServico(id); },
      topico: function () { abrirTarefa({ servico: id }); },
      recebi: function () { registrarPagamento(id); },
      excluir: function () { excluirServico(id); }
    };
    var it = [['editar', 'Editar serviço'], ['topico', 'Novo subtópico']];
    if (aguardandoCliente(s) || semValor(s)) it.push(['recebi', s.valor != null ? 'Registrar pagamento do cliente' : 'Informar valor']);
    it.push('-', ['excluir', 'Excluir serviço', 'danger']);
    abrirMenu(btn, it);
  }

  /* ---------- janelas (não fecham por clique fora; avisam antes de descartar) ---------- */
  function foto(form) { return $$('input,select,textarea', form).map(function (i) { return i.value; }).join('\u0001'); }
  function abrirDlg(d) { d.dataset.foto = foto($('form', d)); d.showModal(); }
  function fecharDlg(d, forcar) {
    if (!forcar && d.dataset.foto !== undefined && foto($('form', d)) !== d.dataset.foto && !confirm('Descartar o que você preencheu?')) return;
    d.close();
  }
  $$('dialog').forEach(function (d) {
    d.addEventListener('cancel', function (e) { e.preventDefault(); fecharDlg(d); }); // Esc também pergunta
    $$('[data-fechar]', d).forEach(function (b) { b.addEventListener('click', function () { fecharDlg(d); }); });
  });

  function abrirServico(id) {
    var s = id ? servico(id) : null, f = $('#s-form');
    st.edServ = id || null;
    f.situacao.innerHTML = (st.d.situacoes || ['Em andamento']).map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    $('#s-eyebrow').textContent = s ? 'Editar serviço' : 'Novo serviço';
    $('#s-titulo').textContent = s ? s.servico : 'Novo serviço';
    $('#s-excluir').hidden = !s;
    var v = s || { situacao: 'Em andamento', pagamento: 'A definir', entrada: hojeISO() };
    ['cliente', 'servico', 'situacao', 'pagamento', 'entrada', 'prazo', 'obs'].forEach(function (k) { f[k].value = v[k] || ''; });
    f.valor.value = v.valor != null ? Number(v.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '';
    $$('.erro', f).forEach(function (i) { i.classList.remove('erro'); });
    $('.mais', f).open = false;
    var n = $('#s-nota'); n.textContent = ''; n.className = 'nota';
    if (s && s.situacao === 'Concluído') {
      if (semValor(s)) { n.textContent = 'Concluído sem valor. Informe o valor ou marque "Sem pagamento" em Mais detalhes.'; n.className = 'nota bad'; }
      else if (s.comissao) n.textContent = 'Comissão: ' + brl(s.comissao) + (s.repasse ? ' · recebida em ' + dataBR(s.repasse) : '');
    } else if (s && s.valor != null) n.textContent = 'Comissão prevista: ' + brl(s.valor * st.d.pct);
    abrirDlg($('#dlg-serv'));
    if (!s) setTimeout(function () { f.servico.focus(); }, 60);
  }
  $('#s-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = this, c = {}, faltando = [];
    ['servico', 'cliente'].forEach(function (k) { var vazio = !f[k].value.trim(); f[k].classList.toggle('erro', vazio); if (vazio) faltando.push(k); });
    if (faltando.length) { toast('Preencha ' + faltando.map(function (k) { return k === 'servico' ? 'o serviço' : 'o cliente'; }).join(' e ') + '.', true); f[faltando[0]].focus(); return; }
    ['cliente', 'servico', 'situacao', 'pagamento', 'entrada', 'prazo', 'obs'].forEach(function (k) { c[k] = f[k].value.trim(); });
    c.valor = f.valor.value.trim() ? num(f.valor.value) : '';
    if (f.valor.value.trim() && c.valor == null) { f.valor.classList.add('erro'); return toast('Valor inválido. Exemplo: 1.500,00', true); }
    fecharDlg($('#dlg-serv'), true);
    acao({ tipo: 'salvarServico', id: st.edServ, campos: c }, st.edServ).catch(function () {});
  });
  $('#s-excluir').addEventListener('click', function () { if (excluirServico(st.edServ)) fecharDlg($('#dlg-serv'), true); });

  function abrirTarefa(modo) {
    var f = $('#t-form'), t = modo.id ? tarefa(modo.id) : null, sid = t ? t.servico : modo.servico, s = servico(sid) || {};
    var ehItem = t ? !!t.pai : !!modo.pai, pai = ehItem ? tarefa(t ? t.pai : modo.pai) : null;
    st.edTar = { id: t ? t.id : null, servico: sid, pai: t ? t.pai : modo.pai || '' };
    st.abertos[sid] = true;
    f.situacao.innerHTML = (st.d.situacoesTarefa || ['A fazer', 'Concluída']).map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    $('#t-eyebrow').textContent = s.servico + (pai ? ' › ' + pai.desc : '');
    $('#t-titulo').textContent = (t ? 'Editar ' : 'Novo ') + (ehItem ? 'item' : 'subtópico');
    $('#t-lbl').firstChild.textContent = ehItem ? 'Item' : 'Subtópico';
    f.desc.placeholder = ehItem ? 'Ex.: Juntar fotos da vistoria' : 'Ex.: Informação complementar';
    f.desc.value = t ? t.desc : ''; f.prazo.value = t ? t.prazo : ''; f.obs.value = t ? t.obs || '' : ''; f.situacao.value = t ? t.situacao : 'A fazer';
    f.desc.classList.remove('erro');
    $('#t-salvar').textContent = t ? 'Salvar' : 'Adicionar';
    $('#t-excluir').hidden = !t;
    abrirDlg($('#dlg-tar'));
    setTimeout(function () { f.desc.focus(); }, 60);
  }
  $('#t-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = this, e2 = st.edTar;
    if (!f.desc.value.trim()) { f.desc.classList.add('erro'); f.desc.focus(); return toast('Escreva o título.', true); }
    var campos = { desc: f.desc.value.trim(), prazo: f.prazo.value, situacao: f.situacao.value, obs: f.obs.value.trim() };
    if (!e2.id) { campos.servico = e2.servico; campos.pai = e2.pai; }
    fecharDlg($('#dlg-tar'), true);
    acao({ tipo: 'salvarTarefa', id: e2.id, campos: campos }, e2.id || e2.servico).catch(function () {});
  });
  $('#t-excluir').addEventListener('click', function () { if (excluirTarefa(st.edTar.id)) fecharDlg($('#dlg-tar'), true); });

  function excluirServico(id) {
    var s = servico(id), n = st.d.tarefas.filter(function (t) { return t.servico === id; }).length;
    if (!confirm('Excluir "' + s.servico + ' — ' + s.cliente + '"' + (n ? ' e ' + n + ' tópico(s)' : '') + '? Não dá para desfazer.')) return false;
    acao({ tipo: 'excluirServico', id: id }, id).catch(function () {});
    return true;
  }
  function excluirTarefa(id) {
    var t = tarefa(id), filhos = itens(id);
    if (!confirm('Excluir "' + t.desc + '"' + (filhos.length ? ' e ' + filhos.length + ' item(ns)' : '') + '? Não dá para desfazer.')) return false;
    filhos.concat([t]).reduce(function (p, x) { return p.then(function () { return acao({ tipo: 'excluirTarefa', id: x.id }, x.id); }); }, Promise.resolve()).catch(function () {});
    return true;
  }

  /* ---------- valor / pagamento do cliente ---------- */
  function pedirValor(id, modo) {
    var s = servico(id); st.valorId = id; st.valorModo = modo || 'concluir';
    $('#v-eyebrow').textContent = modo === 'recebi' ? 'Pagamento do cliente' : 'Serviço concluído';
    $('#v-titulo').textContent = 'Qual o valor recebido?';
    $('#v-nome').textContent = s ? s.servico + ' — ' + s.cliente : '';
    $('#v-sem').hidden = modo === 'recebi';
    $('#v-in').value = ''; $('#v-in').classList.remove('erro');
    abrirDlg($('#dlg-valor'));
    setTimeout(function () { $('#v-in').focus(); }, 60);
  }
  $('#v-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var n = num($('#v-in').value);
    if (!n) { $('#v-in').classList.add('erro'); return toast('Valor inválido. Exemplo: 1.500,00', true); }
    fecharDlg($('#dlg-valor'), true);
    if (st.valorModo === 'recebi') acao({ tipo: 'registrarPagamento', id: st.valorId, valor: n }, st.valorId).catch(function () {});
    else acao({ tipo: 'concluir', id: st.valorId, valor: n }, st.valorId).catch(function () {});
  });
  $$('[data-v]').forEach(function (b) {
    b.addEventListener('click', function () {
      fecharDlg($('#dlg-valor'), true);
      if (b.dataset.v === 'sem') acao({ tipo: 'concluir', id: st.valorId, pagamento: 'Sem pagamento' }, st.valorId).catch(function () {});
      else toast('Valor pendente. Ele aparece em Financeiro › Aguardando cliente.');
    });
  });
  function registrarPagamento(id) {
    var s = servico(id);
    if (s.valor == null) return pedirValor(id, 'recebi');
    acao({ tipo: 'registrarPagamento', id: id }, id).catch(function () {});
  }

  /* ---------- janela: plano de pagamento ---------- */
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var fmtV = function (n) { return n ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; };
  var addMes = function (iso, n) { if (!iso) return ''; var p = iso.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, p[2]); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function linhaParcela(p) {
    var div = document.createElement('div');
    div.className = 'prow' + (p.pagoEm ? ' pago' : '');
    div.dataset.pagoEm = p.pagoEm || ''; div.dataset.comissaoEm = p.comissaoEm || '';
    div.innerHTML = '<input class="pd" placeholder="Descrição (ex.: Entrada)" aria-label="Descrição">' +
      '<input class="pv" inputmode="decimal" placeholder="Valor" aria-label="Valor">' +
      '<input class="pt" type="date" aria-label="Vencimento">' +
      '<label class="pago-ck"><input type="checkbox">Pago</label>' +
      '<button type="button" class="icon-btn" aria-label="Remover parcela"><svg class="ico"><use href="#i-x"/></svg></button>';
    $('.pd', div).value = p.desc || ''; $('.pv', div).value = fmtV(p.valor); $('.pt', div).value = p.venc || '';
    var ck = $('.pago-ck input', div); ck.checked = !!p.pagoEm;
    ck.addEventListener('change', function () { div.dataset.pagoEm = ck.checked ? (div.dataset.pagoEm || hojeISO()) : ''; if (!ck.checked) div.dataset.comissaoEm = ''; div.classList.toggle('pago', ck.checked); resumoPlano(); });
    $('.icon-btn', div).addEventListener('click', function () { div.remove(); resumoPlano(); });
    $('.pv', div).addEventListener('input', resumoPlano);
    return div;
  }
  function lerPlano() {
    return $$('#p-lista .prow').map(function (d) { return { desc: $('.pd', d).value.trim(), valor: num($('.pv', d).value), venc: $('.pt', d).value, pagoEm: d.dataset.pagoEm, comissaoEm: d.dataset.comissaoEm }; });
  }
  function preencherPlano(lista) { var l = $('#p-lista'); l.innerHTML = ''; lista.forEach(function (p) { l.appendChild(linhaParcela(p)); }); resumoPlano(); }
  function resumoPlano() {
    var total = num($('#p-total').value), soma = r2(lerPlano().reduce(function (a, p) { return a + (p.valor || 0); }, 0)), el = $('#p-resumo');
    if (!lerPlano().length) { el.textContent = 'Escolha um modelo acima ou adicione as parcelas.'; el.className = 'p-resumo'; return; }
    var dif = total ? r2(total - soma) : 0;
    el.textContent = 'Soma das parcelas: ' + brl(soma) + (total ? (dif === 0 ? ' · confere com o total ✓' : dif > 0 ? ' · faltam ' + brl(dif) : ' · passou ' + brl(-dif)) : '');
    el.className = 'p-resumo' + (total && dif === 0 ? ' ok' : total ? ' bad' : '');
  }
  function abrirPlano(id) {
    var s = servico(id); st.edPlano = id;
    $('#p-eyebrow').textContent = s.servico + ' — ' + s.cliente;
    $('#p-total').value = fmtV(totalDe(s));
    $$('#p-modelos button').forEach(function (b) { b.classList.remove('on'); });
    $('#p-gerador').hidden = true; $('#p-ent').value = ''; $('#p-n').value = 2; $('#p-venc').value = addMes(hojeISO(), 1);
    preencherPlano(parcelasDe(id).map(function (p) { return Object.assign({}, p); }));
    abrirDlg($('#dlg-pag'));
    if (!totalDe(s)) setTimeout(function () { $('#p-total').focus(); }, 60);
  }
  function gerar(modelo) {
    var total = num($('#p-total').value);
    if (!total && modelo !== 'livre') { $('#p-total').classList.add('erro'); $('#p-total').focus(); return toast('Informe primeiro o valor total.', true); }
    $('#p-total').classList.remove('erro');
    if (modelo === 'vista') return preencherPlano([{ desc: 'Pagamento à vista', valor: total }]);
    if (modelo === 'metade') return preencherPlano([{ desc: 'Entrada (50%)', valor: r2(total / 2) }, { desc: 'Na entrega (50%)', valor: r2(total - r2(total / 2)) }]);
    if (modelo === 'livre') { if (!lerPlano().length) preencherPlano([{ desc: 'Entrada' }]); return; }
    var ent = modelo === 'entrada' ? (num($('#p-ent').value) || 0) : 0, n = Math.max(1, Math.min(36, parseInt($('#p-n').value, 10) || 1));
    var resto = r2(total - ent), cada = r2(resto / n), lista = [];
    if (ent) lista.push({ desc: 'Entrada', valor: ent });
    for (var i = 0; i < n; i++) lista.push({ desc: 'Parcela ' + (i + 1) + '/' + n, valor: i === n - 1 ? r2(resto - cada * (n - 1)) : cada, venc: addMes($('#p-venc').value, i) });
    preencherPlano(lista);
  }
  $('#p-modelos').addEventListener('click', function (e) {
    var b = e.target.closest('[data-modelo]'); if (!b) return;
    $$('#p-modelos button').forEach(function (x) { x.classList.toggle('on', x === b); });
    var m = b.dataset.modelo, gera = m === 'entrada' || m === 'iguais';
    $('#p-gerador').hidden = !gera; $('#p-ent-lbl').hidden = m !== 'entrada';
    if (!gera) gerar(m); else if (m === 'entrada' && !$('#p-ent').value && num($('#p-total').value)) $('#p-ent').value = fmtV(r2(num($('#p-total').value) / 2));
  });
  $('#p-gerar').addEventListener('click', function () { gerar($('#p-modelos .on').dataset.modelo); });
  $('#p-add').addEventListener('click', function () { $('#p-lista').appendChild(linhaParcela({ desc: 'Parcela ' + ($$('#p-lista .prow').length + 1) })); resumoPlano(); $('#p-lista .prow:last-child .pv').focus(); });
  $('#p-total').addEventListener('input', resumoPlano);
  $('#p-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var total = num($('#p-total').value), lista = lerPlano();
    if (lista.some(function (p) { return !p.valor; })) return toast('Preencha o valor de todas as parcelas (ou remova as vazias).', true);
    var soma = r2(lista.reduce(function (a, p) { return a + p.valor; }, 0));
    if (total && lista.length && soma !== r2(total) && !confirm('A soma das parcelas (' + brl(soma) + ') é diferente do total (' + brl(total) + '). Salvar mesmo assim?')) return;
    fecharDlg($('#dlg-pag'), true);
    acao({ tipo: 'salvarParcelas', servico: st.edPlano, total: total || soma, parcelas: lista }, st.edPlano).catch(function () {});
  });

  /* ---------- aba Preços: histórico em salários mínimos ---------- */
  st.precos = null; st.pAbertos = {}; st.pFiltro = 'Todos'; st.pBusca = '';
  function carregarPrecos(forcar) {
    if (st.precos && !forcar) return renderPrecos();
    if (DEMO) { st.precos = window.PS_PRECOS_DEMO || { precos: [], sm: [] }; return renderPrecos(); }
    $('#precos-lista').innerHTML = '<div class="vazio">Carregando o histórico…</div>';
    api({ rota: 'precos' }).then(function (v) { st.precos = v; renderPrecos(); }).catch(function () {});
  }
  function smEm(data) { var t = st.precos.sm, v = t.length ? t[0].valor : 1; t.forEach(function (x) { if (x.desde <= data) v = x.valor; }); return v; }
  var fmtSM = function (n) { return n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: n < 1 ? 2 : 1 }) + ' SM'; };
  function estat(l) {
    var v = l.map(function (x) { return x.sm; }).sort(function (a, b) { return a - b; }), n = v.length;
    return { n: n, min: v[0], max: v[n - 1], med: n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, media: v.reduce(function (a, b) { return a + b; }, 0) / n };
  }
  function renderPrecos() {
    if (!st.precos) return;
    var smHoje = st.precos.sm.length ? st.precos.sm[st.precos.sm.length - 1] : { valor: 0, desde: '' };
    $('#precos-sub').textContent = 'Valores em salários mínimos (SM) da data de cada preço. "Hoje" usa o SM vigente: ' + brl(smHoje.valor) + ' (desde ' + dataBR(smHoje.desde) + ').';
    var q = norm(st.pBusca);
    var todos = st.precos.precos.map(function (p) { return Object.assign({ sm: p.valor / smEm(p.data) }, p); })
      .filter(function (p) { return st.pFiltro === 'Todos' || (st.pFiltro === 'Contratados' ? p.situacao === 'Contratado' : p.situacao !== 'Contratado'); })
      .filter(function (p) { return !q || norm(p.categoria + ' ' + p.subtipo + ' ' + p.descricao + ' ' + p.cliente).indexOf(q) >= 0; });
    $('#precos-filtros').innerHTML = ['Todos', 'Contratados', 'Propostas'].map(function (f) { return '<button class="chip' + (f === st.pFiltro ? ' on' : '') + '" data-pfiltro="' + f + '">' + f + '</button>'; }).join('');
    var grupos = {};
    todos.forEach(function (p) { var k = p.pacote ? 'Pacotes (vários serviços juntos)' : p.categoria || 'Outros serviços'; (grupos[k] = grupos[k] || []).push(p); });
    var fim = ['Pacotes (vários serviços juntos)', 'Outros serviços'];
    var chaves = Object.keys(grupos).sort(function (a, b) { return (fim.indexOf(a) - fim.indexOf(b)) || grupos[b].length - grupos[a].length; });
    $('#precos-lista').innerHTML = chaves.length ? chaves.map(function (k) { return secaoPreco(k, grupos[k], smHoje.valor); }).join('') : '<div class="vazio">Nenhum preço encontrado.</div>';
  }
  function secaoPreco(nome, l, smHoje) {
    var e = estat(l), aberto_ = !!st.pAbertos[nome], anos = l.map(function (p) { return p.data.slice(0, 4); }).sort();
    var topo = '<div class="card-top"><span class="pp-ico">' + l.length + '</span>' +
      '<button class="c-body" data-ptoggle="' + esc(nome) + '"><span class="c-title">' + esc(nome) + '</span><span class="c-line">' + l.length + ' preço' + (l.length > 1 ? 's' : '') + ' · ' + (anos[0] === anos[anos.length - 1] ? anos[0] : anos[0] + '–' + anos[anos.length - 1]) + ' · faixa ' + fmtSM(e.min) + ' a ' + fmtSM(e.max) + '</span></button>' +
      '<div class="c-val"><b>' + fmtSM(e.med) + '</b><small>≈ ' + brl(Math.round(e.med * smHoje / 50) * 50) + ' hoje</small></div>' +
      '<button class="chev" data-ptoggle="' + esc(nome) + '" aria-label="' + (aberto_ ? 'Recolher' : 'Expandir') + '"><svg class="ico"><use href="#i-chev"/></svg></button></div>';
    if (!aberto_) return '<article class="card pp">' + topo + '</article>';
    var porAno = {}, porSub = {};
    l.forEach(function (p) { (porAno[p.data.slice(0, 4)] = porAno[p.data.slice(0, 4)] || []).push(p); if (p.subtipo) (porSub[p.subtipo] = porSub[p.subtipo] || []).push(p); });
    var kpi = [['Mínimo', e.min], ['Mediana', e.med], ['Média', e.media], ['Máximo', e.max]].map(function (x) {
      return '<div><span>' + x[0] + '</span><b>' + fmtSM(x[1]) + '</b><small>≈ ' + brl(Math.round(x[1] * smHoje / 50) * 50) + '</small></div>'; }).join('');
    var tabAno = '<table class="pt"><thead><tr><th>Ano</th><th class="n">Qtde</th><th class="n">Mínimo</th><th class="n">Mediana</th><th class="n">Máximo</th></tr></thead><tbody>' +
      Object.keys(porAno).sort().reverse().map(function (a) { var s = estat(porAno[a]); return '<tr><td>' + a + '</td><td class="n">' + s.n + '</td><td class="n">' + fmtSM(s.min) + '</td><td class="n"><b>' + fmtSM(s.med) + '</b></td><td class="n">' + fmtSM(s.max) + '</td></tr>'; }).join('') + '</tbody></table>';
    var subs = Object.keys(porSub).length > 1 ? '<div class="pp-subs">' + Object.keys(porSub).map(function (k) { var s = estat(porSub[k]); return '<span class="tag plain">' + esc(k) + ' · ' + fmtSM(s.med) + ' (' + s.n + ')</span>'; }).join('') + '</div>' : '';
    var lista = l.slice().sort(function (a, b) { return a.data < b.data ? 1 : -1; }).map(function (p) {
      var tag = p.situacao === 'Contratado' ? 'ok' : p.situacao === 'Cancelada' ? 'bad' : 'plain';
      return '<div class="pr"><div><b>' + esc(p.descricao) + '</b><small>' + p.data.slice(5, 7) + '/' + p.data.slice(0, 4) + ' · ' + esc(p.cliente || '—') + ' · ' + esc(p.fonte) + (p.obs ? ' · ' + esc(p.obs) : '') + '</small></div>' +
        '<div class="pr-v"><b>' + fmtSM(p.sm) + '</b><small>' + brl(p.valor) + '</small><span class="tag ' + tag + '">' + esc(p.situacao || 'Proposta') + '</span></div></div>';
    }).join('');
    return '<article class="card pp open">' + topo + '<div class="c-exp"><div class="pp-kpis">' + kpi + '</div>' + subs +
      '<section class="c-sec"><h4>Por ano</h4>' + tabAno + '</section><section class="c-sec"><h4>Preços registrados</h4>' + lista + '</section></div></article>';
  }
  $('#precos-busca').addEventListener('input', function () { st.pBusca = this.value; renderPrecos(); });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ptoggle],[data-pfiltro]'); if (!t) return;
    if (t.dataset.ptoggle) st.pAbertos[t.dataset.ptoggle] = !st.pAbertos[t.dataset.ptoggle]; else st.pFiltro = t.dataset.pfiltro;
    renderPrecos();
  });

  /* ---------- eventos ---------- */
  document.addEventListener('click', function (e) {
    if (!e.target.closest('#menu') && !e.target.closest('[data-menu],#m-menu')) fecharMenu();
    var el = e.target.closest('[data-filtro],[data-view],[data-ck-serv],[data-ck-tar],[data-menu],[data-novo-item],[data-ed-tar],[data-editar],[data-novo],[data-recebi],[data-toggle],[data-novo-sub],[data-plano],[data-pc],[data-excluir],[data-com]');
    if (!el || (!st.d && !el.dataset.view)) return;
    var ds = el.dataset;
    if (ds.view) return mudarView(ds.view);
    if (ds.toggle) { st.abertos[ds.toggle] = !st.abertos[ds.toggle]; renderLista(); return; }
    if (ds.novoSub) return abrirTarefa({ servico: ds.novoSub });
    if (ds.plano) return abrirPlano(ds.plano);
    if (ds.excluir) return excluirServico(ds.excluir);
    if (ds.pc) {
      var pc = (st.d.parcelas || []).find(function (x) { return x.id === ds.pc; });
      if (pc.pagoEm && !confirm('Desmarcar "' + pc.desc + '" como paga?')) return;
      return acao({ tipo: 'pagarParcela', id: pc.id, desfazer: !!pc.pagoEm }, pc.id).catch(function () {});
    }
    if (ds.com) {
      if (ds.desfazer && !confirm('Desmarcar as comissões deste mês como pagas?')) return;
      return acao({ tipo: 'comissaoParcelas', ids: ds.com.split(',').filter(Boolean), desfazer: !!ds.desfazer }).catch(function () {});
    }
    if (ds.filtro) { st.filtro = ds.filtro; mudarView('servicos'); renderFiltros(); renderLista(); return; }
    if (ds.novo !== undefined) return abrirServico(null);
    if (ds.menu) return menuServico(el, ds.menu);
    if (ds.ckServ) {
      var s = servico(ds.ckServ);
      if (s.situacao === 'Concluído') { if (confirm('Reabrir "' + s.servico + '"? Ele volta para Em andamento.')) acao({ tipo: 'salvarServico', id: s.id, campos: { situacao: 'Em andamento' } }, s.id).catch(function () {}); }
      else acao({ tipo: 'salvarServico', id: s.id, campos: { situacao: 'Concluído' } }, s.id).catch(function () {});
      return;
    }
    if (ds.ckTar) { var t = tarefa(ds.ckTar); return acao({ tipo: 'salvarTarefa', id: t.id, campos: { situacao: t.situacao === 'Concluída' ? 'A fazer' : 'Concluída' } }, t.id).catch(function () {}); }
    if (ds.novoItem) return abrirTarefa({ servico: tarefa(ds.novoItem).servico, pai: ds.novoItem });
    if (ds.edTar) return abrirTarefa({ id: ds.edTar });
    if (ds.editar) return abrirServico(ds.editar);
    if (ds.recebi) return registrarPagamento(ds.recebi);
  });
  function mudarView(v) {
    st.view = v; ['servicos', 'financeiro', 'precos'].forEach(function (k) { $('#view-' + k).hidden = v !== k; }); if (v === 'precos') carregarPrecos();
    $('#mbar-titulo').textContent = { financeiro: 'Financeiro', precos: 'Preços' }[v] || 'Serviços';
    $('.fab').hidden = v !== 'servicos';
    $$('[data-view]').forEach(function (b) { b.classList.toggle('on', b.dataset.view === v); });
    window.scrollTo(0, 0);
  }
  function alternarTema() {
    var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t; try { localStorage.setItem('ps-tema2', t); } catch (e) {}
    $('#btn-tema span').textContent = t === 'dark' ? 'Tema claro' : 'Tema escuro';
  }
  $('#btn-tema span').textContent = document.documentElement.dataset.theme === 'dark' ? 'Tema claro' : 'Tema escuro';
  $('#busca').addEventListener('input', function () { st.busca = this.value; renderLista(); });
  $('#btn-sync').addEventListener('click', function () { carregar(); if (st.view === 'precos') carregarPrecos(true); });
  $('#m-sync').addEventListener('click', carregar);
  $('#btn-tema').addEventListener('click', alternarTema);
  $('#btn-entrar').addEventListener('click', entrar);
  $('#conta').addEventListener('click', function () { if (confirm('Sair da sua conta neste aparelho?')) sair(); });
  $('#m-menu').addEventListener('click', function (e) {
    var s = lerSessao();
    menuAcao = { tema: alternarTema, sair: function () { if (confirm('Sair da sua conta neste aparelho?')) sair(); } };
    abrirMenu(e.currentTarget, [['tema', document.documentElement.dataset.theme === 'dark' ? 'Tema claro' : 'Tema escuro'], '-', ['sair', 'Sair' + (s && s.email ? ' (' + s.email + ')' : ''), 'danger']]);
  });
  window.addEventListener('resize', fecharMenu);
  window.addEventListener('scroll', fecharMenu, { passive: true });

  /* ---------- modo demonstração (?demo) ---------- */
  function demoApi(body) {
    var d = st.d && st.d.demo ? st.d : JSON.parse(JSON.stringify(window.PS_DEMO));
    d.ok = true; d.demo = true; d.geradoEm = new Date().toISOString();
    var sv = function (id) { return d.servicos.find(function (s) { return s.id === id; }); };
    if (body.rota === 'acao') {
      d.msg = '✔ Feito (demonstração)'; d.precisaValor = null;
      var c = body.campos || {};
      if (body.tipo === 'salvarTarefa' && !body.id) d.tarefas.push(Object.assign({ id: 'AT-D' + d.tarefas.length, tipo: c.pai ? 'Subtarefa' : 'Tarefa', situacao: 'A fazer', dias: null }, c));
      if (body.tipo === 'salvarTarefa' && body.id) Object.assign(d.tarefas.find(function (t) { return t.id === body.id; }), c);
      if (body.tipo === 'excluirTarefa') d.tarefas = d.tarefas.filter(function (t) { return t.id !== body.id; });
      if (body.tipo === 'excluirServico') d.servicos = d.servicos.filter(function (s) { return s.id !== body.id; });
      if (body.tipo === 'salvarServico' && body.id) { var s = sv(body.id); if (c.situacao === 'Concluído' && s.situacao !== 'Concluído') { s.concluido = hojeISO(); if (s.valor == null) d.precisaValor = s.id; } Object.assign(s, c); if (s.situacao === 'Concluído' && s.valor) s.comissao = s.valor * d.pct; }
      if (body.tipo === 'concluir') { var s2 = sv(body.id); if (body.valor) { s2.valor = body.valor; s2.pagamento = 'Pago'; s2.pagoEm = hojeISO(); s2.comissao = body.valor * d.pct; } else { s2.pagamento = 'Sem pagamento'; s2.comissao = 0; } }
      if (body.tipo === 'registrarPagamento') { var s3 = sv(body.id); if (body.valor) s3.valor = body.valor; s3.pagamento = 'Pago'; s3.pagoEm = hojeISO(); s3.comissao = s3.valor * d.pct; }
      d.parcelas = d.parcelas || [];
      var pcl = function (id) { return d.parcelas.find(function (p) { return p.id === id; }); };
      if (body.tipo === 'salvarParcelas') { d.parcelas = d.parcelas.filter(function (p) { return p.servico !== body.servico; }).concat(body.parcelas.map(function (p, i) { return Object.assign({ id: 'PC-D' + Date.now() + i, servico: body.servico }, p); })); sv(body.servico).valor = body.total; }
      if (body.tipo === 'pagarParcela') pcl(body.id).pagoEm = body.desfazer ? '' : hojeISO();
      if (body.tipo === 'comissaoParcelas') body.ids.forEach(function (id) { pcl(id).comissaoEm = body.desfazer ? '' : hojeISO(); });
      if ((body.tipo === 'concluir' || body.tipo === 'registrarPagamento') && body.valor) d.parcelas.push({ id: 'PC-D' + Date.now(), servico: body.id, desc: 'Pagamento único', valor: body.valor, pagoEm: hojeISO() });
    }
    st.d = d; render();
    return Promise.resolve(d);
  }

  /* ---------- início ---------- */
  if ('serviceWorker' in navigator && !DEMO && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
  conta();
  if (DEMO) { var sc = document.createElement('script'); sc.src = 'demo.js'; sc.onload = carregar; document.body.appendChild(sc); return; }
  try { st.d = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) {}
  if (st.d) render();
  if (lerSessao()) carregar(); else telaLogin();
  setInterval(function () { if (!document.hidden && lerSessao() && !st.ocupado && !$('dialog[open]')) carregar(); }, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && lerSessao() && st.d && !$('dialog[open]') && Date.now() - new Date(st.d.geradoEm) > 60000) carregar(); });
})();
