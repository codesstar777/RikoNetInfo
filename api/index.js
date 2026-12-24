const crypto = require('crypto');
// ===== CONFIGURAÇÃO: cole aqui a URL e o token do seu banco Upstash =====
const U = 'https://choice-worm-261980.upstash.io';
const T = 'gQAAAAAAA_9cAAIgcDE1MjA5YTJlZjI4Y2U0YzIxYTI4NjhkMmU4OWNiYjgxYg';
const PIN = '020414', BOT = 'rikonet', SEC = 'rikonet-segredo-' + PIN;
// ========================================================================
const pipe = async q => (await (await fetch(U + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + T }, body: JSON.stringify(q) })).json()).map(x => x.result);
const sign = t => crypto.createHmac('sha256', SEC).update(String(t)).digest('hex');
const ok = tk => {
  const [t, s] = String(tk || '').split('.');
  if (!(Number(t) > Date.now()) || !s) return false;
  const e = sign(t);
  return s.length === e.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e));
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = req.query.a, b = req.body || {}, S = (c, j) => res.status(c).json(j);
  try {
    if (!U.startsWith('http') || T.startsWith('COLE')) return S(500, { e: 'Cole a URL e o token do Upstash no api/index.js' });

    if (a === 'login') {
      const k = 'tries:' + String(req.headers['x-forwarded-for'] || 'x').split(',')[0].trim();
      const [n] = await pipe([['INCR', k], ['EXPIRE', k, 900]]);
      if (n > 5) return S(429, { e: 'Muitas tentativas. Espere 15 minutos.' });
      if (String(b.pin) !== PIN) return S(401, { e: 'PIN errado' });
      await pipe([['DEL', k]]);
      const t = Date.now() + 12 * 3600 * 1000;
      return S(200, { t: t + '.' + sign(t) });
    }

    if (a === 'bot') {
      if (req.headers['x-bot-key'] !== BOT) return S(401, {});
      const q = [];
      if (b.hb) q.push(['SET', 'status', JSON.stringify({ ...b.hb, t: Date.now() })]);
      if (b.logs && b.logs.length) q.push(['LPUSH', 'logs', ...b.logs], ['LTRIM', 'logs', 0, 99]);
      if (b.erros && b.erros.length) q.push(['LPUSH', 'erros', ...b.erros], ['LTRIM', 'erros', 0, 49]);
      if (b.done) q.push(['SET', 'job:' + b.done.id, JSON.stringify(b.done), 'EX', 600]);
      q.push(['LPOP', 'jobs']);
      const r = await pipe(q), j = r[r.length - 1];
      return S(200, { job: j ? JSON.parse(j) : null });
    }

    if (!ok((req.headers.authorization || '').slice(7))) return S(401, { e: 'login' });

    if (a === 'status') {
      const [s, l, e] = await pipe([['GET', 'status'], ['LRANGE', 'logs', 0, 59], ['LRANGE', 'erros', 0, 39]]);
      return S(200, { now: Date.now(), s: s ? JSON.parse(s) : null, l: l || [], e: e || [] });
    }
    if (a === 'fig') {
      const img = String(b.img || '');
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(img) || img.length > 900000) return S(400, { e: 'Imagem inválida ou grande demais' });
      const id = crypto.randomUUID();
      await pipe([['RPUSH', 'jobs', JSON.stringify({ id, img })], ['LTRIM', 'jobs', -5, -1]]);
      return S(200, { id });
    }
    if (a === 'res') {
      const id = String(req.query.id || '');
      if (!/^[\w-]{36}$/.test(id)) return S(400, {});
      const [r] = await pipe([['GET', 'job:' + id]]);
      return S(200, { r: r ? JSON.parse(r) : null });
    }
    return S(404, {});
  } catch (e) { return S(500, { e: 'Erro no servidor' }); }
};
