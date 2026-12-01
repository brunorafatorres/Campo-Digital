const money = (value) => new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL',
}).format(Number(value));
const percent = (value) => new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
}).format(Number(value));

function reference(value) {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value || '{}') || {}; } catch { return {}; }
}

function period(row) {
  if (!row.periodo_inicio || !row.periodo_fin) return '';
  const date = (value) => String(value).slice(0, 10).split('-').reverse().join('/');
  return ` entre ${date(row.periodo_inicio)} e ${date(row.periodo_fin)}`;
}

export function buildNotifications(rows, preferences = {}) {
  if (preferences.alertas_ativas === false) return [];
  const seen = new Set();
  const notifications = [];

  for (const row of rows) {
    const data = reference(row.datos_referencia);
    const expenses = preferences.avisar_aumento !== false && Array.isArray(data.alertas_despesas)
      ? data.alertas_despesas : [];
    const unusual = preferences.avisar_atipicas !== false && Array.isArray(data.movimentacoes_atipicas)
      ? data.movimentacoes_atipicas : [];

    for (const [index, alert] of expenses.entries()) {
      const increaseAmount = Number(alert.total_atual) - Number(alert.total_anterior);
      if (preferences.valor_minimo_aumento > 0 && Number.isFinite(increaseAmount)
        && increaseAmount < Number(preferences.valor_minimo_aumento)) continue;
      const category = String(alert.categoria || 'uma categoria');
      const key = `despesa:${alert.categoria_id || category}:${row.periodo_inicio}:${row.periodo_fin}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const increase = Number(alert.percentual_aumento);
      const change = Number.isFinite(increase) && alert.percentual_aumento != null
        ? ` aumentaram ${percent(increase)}%` : ' aumentaram';
      const amounts = Number.isFinite(Number(alert.total_anterior)) && alert.total_anterior != null
        && Number.isFinite(Number(alert.total_atual)) && alert.total_atual != null
        ? `, de ${money(alert.total_anterior)} para ${money(alert.total_atual)}` : '';
      const limit = Number(alert.percentual_configurado);
      notifications.push({
        id: `${row.id}:despesa:${index}`, insight_id: row.id, tipo: 'DESPESA',
        titulo: `Aumento de despesas: ${category}`,
        mensagem: `As despesas com ${category}${change}${amounts}${period(row)}.${Number.isFinite(limit) && alert.percentual_configurado != null ? ` O limite configurado era ${percent(limit)}%.` : ''} Confira os lançamentos dessa categoria.`,
        criado_em: row.criado_em,
      });
    }

    for (const [index, alert] of unusual.entries()) {
      const description = String(alert.descricao || 'Movimentação');
      const key = `atipica:${alert.id || `${description}:${alert.data}`}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const amount = alert.valor != null && Number.isFinite(Number(alert.valor))
        ? ` de ${money(alert.valor)}` : '';
      const baseline = alert.media_historica != null && Number.isFinite(Number(alert.media_historica))
        ? `, acima da média histórica de ${money(alert.media_historica)}` : '';
      notifications.push({
        id: `${row.id}:atipica:${index}`, insight_id: row.id, tipo: 'ATIPICA',
        titulo: `Movimentação acima do habitual: ${alert.categoria || 'Despesa'}`,
        mensagem: `O lançamento “${description}”${amount}${baseline} merece revisão. Confira o valor e a categoria antes de tomar uma decisão.`,
        criado_em: row.criado_em,
      });
    }
  }
  return notifications.slice(0, 30);
}
