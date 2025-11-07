console.log("✅ app.js carregado com sucesso!");

// máscaras
function maskBRL(input) {
    input.addEventListener('input', () => {
        let v = input.value.replace(/\D/g, '');
        v = (v/100).toFixed(2) + '';
        v = v.replace('.', ',');
        v = v.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        input.value = v;
    });
}
function maskDate(input) {
    input.addEventListener('input', () => {
        let v = input.value.replace(/\D/g,'').slice(0,8);
        if(v.length > 4) v = v.replace(/(\d{2})(\d{2})(\d{1,4})/, '$1/$2/$3');
        else if(v.length > 2) v = v.replace(/(\d{2})(\d{1,2})/, '$1/$2');
        input.value = v;
    });
}
function isDateBR(str) {
    const [d,m,y] = str.split('/').map(Number);
    const date = new Date(y, m-1, d);
    return date && date.getDate()===d && date.getMonth()===m-1 && date.getFullYear()===y;
}

let currentUser = null;
let debitos = [];
let familia = null;

// UI helpers
function show(id){
    document.querySelectorAll('main > section').forEach(sec => sec.classList.add('hidden'));
    const target = document.getElementById(id);
    if(target) target.classList.remove('hidden');
    if(id==='view-lista') refreshLista();
    if(id==='view-saldo') atualizarSaldo();
}

// --- AUTENTICAÇÃO ---
document.getElementById('btn-cadastrar').addEventListener('click', async ()=>{
    const user = document.getElementById('cad-user').value.trim();
    const pass = document.getElementById('cad-pass').value;
    if(!user || !pass){ alert('Preencha usuário e senha'); return; }
    const res = await fetch('/api/cadastrar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:user,senha:pass})});
    const data = await res.json();
    if(!res.ok){ alert(data.erro||'Erro'); return; }
    currentUser = data.usuario;
    document.getElementById('userBadge').innerText = currentUser;
    await carregarEstado();
    show('home');
});

document.getElementById('btn-login').addEventListener('click', async ()=>{
    const user = document.getElementById('login-user').value.trim();
    const pass = document.getElementById('login-pass').value;
    if(!user || !pass){ alert('Preencha usuário e senha'); return; }
    const res = await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:user,senha:pass})});
    const data = await res.json();
    if(!res.ok){ alert(data.erro||'Erro'); return; }
    currentUser = data.usuario;
    document.getElementById('userBadge').innerText = currentUser;
    await carregarEstado();
    show('home');
});

document.getElementById('btn-logout').addEventListener('click', async ()=>{
    await fetch('/api/logout',{method:'POST'});
    currentUser = null; debitos = []; familia = null;
    document.getElementById('userBadge').innerText = 'Desconectado';
    show('auth');
});

// menu cards
document.querySelectorAll('.card-btn').forEach(btn => {
    btn.addEventListener('click', ()=> show(btn.dataset.goto));
});

// ----- FUNÇÕES DE SINCRONIZAÇÃO -----
async function carregarEstado(){
    // carrega débitos
    const res = await fetch('/api/debitos');
    if(res.ok){
        debitos = await res.json();
    } else {
        debitos = [];
    }
    // carrega família
    const rf = await fetch('/api/familia');
    if(rf.ok){
        familia = await rf.json();
        // preencher campos da UI
        document.getElementById('fam-membros').value = familia.membros||0;
        document.getElementById('fam-comodos').value = familia.comodos||0;
        gerarCamposRenda(familia.membros||0, familia.rendas||[]);
    }
    refreshLista();
    atualizarSaldo();
}

// ----- FAMÍLIA -----
const rendasWrapper = document.getElementById('rendas-wrapper');
document.getElementById('btn-salvar-familia').addEventListener('click', async ()=>{
    if(!currentUser){ alert('Faça login'); return; }
    const membros = parseInt(document.getElementById('fam-membros').value)||0;
    const comodos = parseInt(document.getElementById('fam-comodos').value)||0;
    const inputs = document.querySelectorAll('.renda-input');
    const rendas = Array.from(inputs).map(i=> Number(i.value.toString().replace(/\D/g,'')/100) || 0);
    const res = await fetch('/api/familia',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({membros,comodos,rendas})});
    const data = await res.json();
    if(!res.ok){ alert(data.erro||'Erro ao salvar família'); return; }
    alert('Família salva!');
    await carregarEstado();
});

function gerarCamposRenda(n, values=[]){
    rendasWrapper.innerHTML='';
    for(let i=0;i<n;i++){
        const div = document.createElement('div');
        div.className='grid';
        div.style.gap='10px';
        const label = document.createElement('label');
        label.innerText = `Renda do membro ${i+1} (R$)`;
        const input = document.createElement('input');
        input.type='text';
        input.className='renda-input';
        input.value = values[i] ? values[i].toLocaleString('pt-BR',{minimumFractionDigits:2}) : '';
        maskBRL(input);
        label.appendChild(input);
        div.appendChild(label);
        rendasWrapper.appendChild(div);
    }
}

// ----- DÉBITOS -----
const debTotal = document.getElementById('deb-total');
const debVenc = document.getElementById('deb-venc');
maskBRL(debTotal);
maskDate(debVenc);

document.getElementById('btn-add-debito').addEventListener('click', async ()=>{
    if(!currentUser) { alert('Faça login'); return; }
    const nome = document.getElementById('deb-nome').value.trim();
    const total = Number((debTotal.value||'0').toString().replace(/\D/g,'')/100);
    const parcelas = parseInt(document.getElementById('deb-parcelas').value||'0');
    const venc = debVenc.value.trim();
    const cat = document.getElementById('deb-cat').value.trim();
    const forma = document.getElementById('deb-forma').value.trim();
    if(!nome || Number.isNaN(total) || total<=0 || Number.isNaN(parcelas) || parcelas<=0){alert('Preencha nome, valor (>0) e nº de parcelas válido.'); return;}
    if(!isDateBR(venc)){alert('Data de vencimento inválida. Use DD/MM/AAAA.'); return;}
    const payload = {
        nome_debito: nome,
        valor_total: total,
        numero_parcelas: parcelas,
        vencimento: venc,
        categoria: cat,
        forma_pagamento: forma
    };
    const res = await fetch('/api/debito',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){ alert('Erro ao salvar débito'); return; }
    // limpar campos
    document.getElementById('deb-nome').value=''; debTotal.value=''; document.getElementById('deb-parcelas').value=''; debVenc.value=''; document.getElementById('deb-cat').value=''; document.getElementById('deb-forma').value='';
    alert('Débito adicionado!');
    await carregarEstado();
    show('home');
});

async function refreshLista(){
    const tbody = document.getElementById('tbody-debitos');
    tbody.innerHTML = '';
    // debitos já carregados por carregarEstado
    debitos.forEach((d,i)=>{
        const tr = document.createElement('tr');
        tr.innerHTML = `
        <td>${i+1}</td>
        <td>${d.nome_debito}</td>
        <td>${Number(d.valor_total).toLocaleString('pt-BR',{minimumFractionDigits:2})}</td>
        <td>${d.numero_parcelas}</td>
        <td>${(d.valor_parcela||0).toLocaleString('pt-BR',{minimumFractionDigits:2})}</td>
        <td>${d.vencimento}</td>
        <td>${d.status}</td>
        <td>${d.categoria||''}</td>
        <td>${d.forma_pagamento||''}</td>
        <td>${d.data_pagamento||'-'}</td>
        <td>
          <button class="btn ghost" data-idx="${i}" data-id="${d.id}" onclick="apagarDebito(${d.id})">Excluir</button>
        </td>
        `;
        tbody.appendChild(tr);
    });
}

window.apagarDebito = async function(id){
    if(!confirm('Deseja remover este débito?')) return;
    const res = await fetch(`/api/debito/${id}`,{method:'DELETE'});
    if(!res.ok){ alert('Erro ao apagar'); return; }
    await carregarEstado();
    refreshLista();
}

// ----- PAGAMENTO -----
const payData = document.getElementById('pay-data');
maskDate(payData);

document.getElementById('btn-registrar-pag').addEventListener('click', async ()=> {
  const idx = parseInt(document.getElementById('pay-index').value)-1;
  if(idx < 0 || idx >= debitos.length){ alert('Índice inválido'); return; }
  const d = debitos[idx];
  if(!d){ alert('Índice inválido'); return; }
  if(!isDateBR(payData.value)){ alert('Data inválida'); return; }
  const res = await fetch(`/api/debito/${d.id}/pagar`, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({data_pagamento: payData.value})});
  if(!res.ok){ alert('Erro ao registrar pagamento'); return; }
  alert('Pagamento registrado!');
  document.getElementById('pay-index').value=''; payData.value='';
  await carregarEstado();
  show('home');
});

// ----- SALDO -----
function atualizarSaldo(){
    if(!currentUser) return;
    const rendaTotal = (familia && familia.rendas) ? familia.rendas.reduce((a,b)=>a+b,0) : 0;
    const parcelasPendentes = debitos.filter(d=>d.status==='Pendente').reduce((a,b)=>a + Number(b.valor_parcela||0),0);
    const saldoRestante = rendaTotal - parcelasPendentes;
    document.getElementById('s-renda').innerText = rendaTotal.toLocaleString('pt-BR',{minimumFractionDigits:2});
    document.getElementById('s-parcelas').innerText = parcelasPendentes.toLocaleString('pt-BR',{minimumFractionDigits:2});
    document.getElementById('s-saldo').innerText = saldoRestante.toLocaleString('pt-BR',{minimumFractionDigits:2});
}

// ----- BACKUP (EXPORT / IMPORT) -----
document.getElementById('btn-exportar').addEventListener('click', async ()=>{
    if(!currentUser) return alert('Faça login');
    const res = await fetch('/api/exportar');
    if(!res.ok) return alert('Erro exportando');
    const csv = await res.text();
    const a = document.createElement('a');
    const blob = new Blob([csv],{type:'text/csv'});
    a.href = URL.createObjectURL(blob);
    a.download = `${currentUser}_debitos.csv`;
    a.click();
});

document.getElementById('btn-importar').addEventListener('click', async ()=>{
    if(!currentUser) return alert('Faça login');
    const file = document.getElementById('csv-file').files[0];
    if(!file) return alert('Selecione um CSV');
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/importar',{method:'POST', body: form});
    const data = await res.json();
    if(!res.ok) return alert(data.erro || 'Erro na importação');
    alert('Importado com sucesso');
    await carregarEstado();
    show('view-lista');
});

// ----- CONFIGURAÇÕES (apagar dados) -----
document.getElementById('btn-limpar-debitos').addEventListener('click', async ()=>{
    if(!currentUser) return;
    if(!confirm('Apagar todos os débitos do usuário?')) return;
    // para simplicidade: apagar cada débito via DELETE
    for(const d of debitos){
        await fetch(`/api/debito/${d.id}`,{method:'DELETE'});
    }
    alert('Débitos apagados');
    await carregarEstado();
    refreshLista();
});

document.getElementById('btn-limpar-usuario').addEventListener('click', async ()=>{
    if(!currentUser) return;
    if(!confirm('Apagar usuário e todos os dados?')) return;
    // não temos rota para apagar usuário; aviso e sugiro limpar manualmente via sqlite ou implementar endpoint
    alert('Remoção de usuário não implementada no backend (por segurança). Podemos adicionar se quiser.');
});

document.getElementById('btn-limpar-tudo').addEventListener('click', async ()=>{
  if(!confirm('Deseja realmente apagar todos os dados do sistema?')) return;
  alert('Apagar tudo exigirá rota específica no servidor. Posso adicionar se desejar.');
});

// ----- INICIALIZAÇÃO -----
document.addEventListener('DOMContentLoaded', async ()=>{
    // carregar apenas exibição inicial (não autenticado)
    // se sessão no servidor ativa, tentar carregar estado
    try {
        await carregarEstado();
    } catch(e){
        console.log('Sem sessão ativa ou erro ao carregar estado', e);
    }
});
