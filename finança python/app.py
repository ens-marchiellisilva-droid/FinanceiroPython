from flask import Flask, render_template, request, jsonify, session, send_file
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import csv, io, os

app = Flask(__name__)
app.secret_key = 'segredo_super_seguro'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///database.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db = SQLAlchemy(app)

# -------------------- MODELOS --------------------
class Usuario(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    nome = db.Column(db.String(80), unique=True, nullable=False)
    senha = db.Column(db.String(80), nullable=False)
    familia = db.relationship('Familia', backref='usuario', uselist=False)
    debitos = db.relationship('Debito', backref='usuario', lazy=True)

class Debito(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuario.id'), nullable=False)
    nome = db.Column(db.String(200))
    valor_total = db.Column(db.Float)
    parcelas = db.Column(db.Integer)
    vencimento = db.Column(db.String(20))
    categoria = db.Column(db.String(50))
    forma = db.Column(db.String(50))
    pago = db.Column(db.Boolean, default=False)
    data_pagamento = db.Column(db.String(20))
    parcela_index = db.Column(db.Integer, default=1)

class Familia(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    usuario_id = db.Column(db.Integer, db.ForeignKey('usuario.id'), nullable=False)
    membros = db.Column(db.Integer, default=0)
    comodos = db.Column(db.Integer, default=0)
    # armazenaremos rendas como CSV simples "1000;2000;300"
    rendas_csv = db.Column(db.String, default='')

    def rendas_list(self):
        if not self.rendas_csv:
            return []
        return [float(x) for x in self.rendas_csv.split(';') if x!='']

# -------------------- ROTAS --------------------
@app.route('/')
def index():
    return render_template('index.html')

# --- AUTENTICAÇÃO (simples) ---
@app.route('/api/cadastrar', methods=['POST'])
def cadastrar():
    dados = request.json
    nome = dados.get('usuario')
    senha = dados.get('senha')
    if not nome or not senha:
        return jsonify({'erro': 'Usuário e senha são obrigatórios'}), 400
    if Usuario.query.filter_by(nome=nome).first():
        return jsonify({'erro': 'Usuário já existe'}), 400
    u = Usuario(nome=nome, senha=senha)
    db.session.add(u)
    db.session.commit()
    session['usuario'] = u.nome
    return jsonify({'msg':'Usuário cadastrado','usuario':u.nome})

@app.route('/api/login', methods=['POST'])
def login():
    dados = request.json
    nome = dados.get('usuario')
    senha = dados.get('senha')
    u = Usuario.query.filter_by(nome=nome, senha=senha).first()
    if not u:
        return jsonify({'erro':'Usuário ou senha incorretos'}), 400
    session['usuario'] = u.nome
    return jsonify({'msg':'Logado com sucesso','usuario':u.nome})

@app.route('/api/logout', methods=['POST'])
def logout():
    session.pop('usuario', None)
    return jsonify({'msg':'Logout efetuado'})

# --- DÉBITOS ---
@app.route('/api/debitos', methods=['GET'])
def listar_debitos():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    debs = []
    for d in u.debitos:
        debs.append({
            'id': d.id,
            'nome_debito': d.nome,
            'valor_total': d.valor_total,
            'numero_parcelas': d.parcelas,
            'valor_parcela': round((d.valor_total / d.parcelas) if d.parcelas else d.valor_total, 2),
            'vencimento': d.vencimento,
            'status': 'Pago' if d.pago else 'Pendente',
            'categoria': d.categoria,
            'forma_pagamento': d.forma,
            'data_pagamento': d.data_pagamento,
            'parcela': d.parcela_index
        })
    return jsonify(debs)

@app.route('/api/debito', methods=['POST'])
def adicionar_debito():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    dados = request.json
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    nome = dados.get('nome_debito')
    valor_total = float(dados.get('valor_total') or 0)
    numero_parcelas = int(dados.get('numero_parcelas') or 1)
    vencimento = dados.get('vencimento') or ''
    categoria = dados.get('categoria') or ''
    forma = dados.get('forma_pagamento') or ''
    d = Debito(usuario_id=u.id, nome=nome, valor_total=valor_total, parcelas=numero_parcelas,
               vencimento=vencimento, categoria=categoria, forma=forma, pago=False, parcela_index=1)
    db.session.add(d)
    db.session.commit()
    return jsonify({'msg':'Débito criado','id': d.id})

@app.route('/api/debito/<int:debito_id>/pagar', methods=['POST'])
def pagar_debito(debito_id):
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    d = Debito.query.get(debito_id)
    if not d:
        return jsonify({'erro':'Débito não encontrado'}), 404
    payload = request.json or {}
    data_pag = payload.get('data_pagamento') or datetime.now().strftime("%d/%m/%Y")
    d.pago = True
    d.data_pagamento = data_pag
    # se tiver parcelas, incrementar e gerar próxima parcela se houver
    if d.parcela_index < d.parcelas:
        next_index = d.parcela_index + 1
        # calcula próximo vencimento simples (muda mês)
        try:
            dia,mes,ano = [int(x) for x in d.vencimento.split('/')]
            from datetime import date
            from dateutil.relativedelta import relativedelta
            dt = date(ano,mes,dia) + relativedelta(months=+1)
            venc_next = dt.strftime("%d/%m/%Y")
        except Exception:
            venc_next = d.vencimento
        new = Debito(usuario_id=d.usuario_id,
                     nome=d.nome,
                     valor_total=d.valor_total,
                     parcelas=d.parcelas,
                     vencimento=venc_next,
                     categoria=d.categoria,
                     forma=d.forma,
                     pago=False,
                     data_pagamento=None,
                     parcela_index=next_index)
        db.session.add(new)
    db.session.commit()
    return jsonify({'msg':'Pagamento registrado'})

# --- FAMÍLIA (GET/POST) ---
@app.route('/api/familia', methods=['GET'])
def get_familia():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    f = u.familia
    if not f:
        return jsonify({'membros':0,'comodos':0,'rendas':[]})
    return jsonify({'membros': f.membros, 'comodos': f.comodos, 'rendas': f.rendas_list()})

@app.route('/api/familia', methods=['POST'])
def save_familia():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    dados = request.json
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    f = u.familia
    if not f:
        f = Familia(usuario_id=u.id)
    f.membros = int(dados.get('membros') or 0)
    f.comodos = int(dados.get('comodos') or 0)
    rendas = dados.get('rendas') or []
    f.rendas_csv = ';'.join([str(float(x)) for x in rendas])
    db.session.add(f)
    db.session.commit()
    return jsonify({'msg':'Família salva'})

# --- EXPORTAR CSV (débitos do usuário) ---
@app.route('/api/exportar', methods=['GET'])
def exportar_csv():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['nome_debito','valor_total','numero_parcelas','valor_parcela','vencimento','status','categoria','forma_pagamento','data_pagamento'])
    for d in u.debitos:
        vp = round((d.valor_total / d.parcelas) if d.parcelas else d.valor_total, 2)
        writer.writerow([d.nome, d.valor_total, d.parcelas, vp, d.vencimento, 'Pago' if d.pago else 'Pendente', d.categoria, d.forma, d.data_pagamento or ''])
    output.seek(0)
    return (output.getvalue(), 200, {
        'Content-Type': 'text/csv',
        'Content-Disposition': f'attachment; filename={u.nome}_debitos.csv'
    })

# --- IMPORTAR CSV (espera file field 'file') ---
@app.route('/api/importar', methods=['POST'])
def importar_csv():
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    if 'file' not in request.files:
        return jsonify({'erro':'Arquivo não enviado'}), 400
    file = request.files['file']
    text = file.stream.read().decode('utf-8')
    lines = [row for row in csv.reader(io.StringIO(text))]
    header = lines[0] if lines else []
    u = Usuario.query.filter_by(nome=session['usuario']).first()
    # apagar débitos antigos do usuário? aqui vamos apenas acrescentar
    for row in lines[1:]:
        if not row: continue
        nome = row[0]
        try:
            valor_total = float(row[1])
        except:
            valor_total = 0
        try:
            parcelas = int(row[2])
        except:
            parcelas = 1
        venc = row[4] if len(row)>4 else ''
        categoria = row[6] if len(row)>6 else ''
        forma = row[7] if len(row)>7 else ''
        pago = (row[5].strip().lower()=='pago') if len(row)>5 else False
        data_pag = row[8] if len(row)>8 else None
        d = Debito(usuario_id=u.id, nome=nome, valor_total=valor_total, parcelas=parcelas,
                   vencimento=venc, categoria=categoria, forma=forma, pago=pago, data_pagamento=data_pag)
        db.session.add(d)
    db.session.commit()
    return jsonify({'msg':'Importação concluída'})

# --- REMOVER DÉBITO ---
@app.route('/api/debito/<int:debito_id>', methods=['DELETE'])
def apagar_debito(debito_id):
    if 'usuario' not in session:
        return jsonify({'erro':'Não autenticado'}), 401
    d = Debito.query.get(debito_id)
    if not d:
        return jsonify({'erro':'Não encontrado'}), 404
    db.session.delete(d)
    db.session.commit()
    return jsonify({'msg':'Débito apagado'})

# -------------------- MAIN --------------------
if __name__ == '__main__':
    with app.app_context():
        db.create_all()
    print("✅ Servidor rodando em http://127.0.0.1:5000")
    app.run(debug=True)
