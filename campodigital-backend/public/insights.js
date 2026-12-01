export function createInsights({ api, toast, onUnauthorized }) {
  const $ = (selector) => document.querySelector(selector);
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const money = (value) => new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL',
  }).format(Number(value));
  const date = (value) => value ? value.split('-').reverse().join('/') : '';
  const localDate = (value) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  let history = [];
  let epoch = 0;
  let currentInsightId = null;
  let currentPeriod = null;

  function comparison(item, current, previous) {
    if (current == null || previous == null) return 'Sem dados para comparação';
    const amounts = `${money(previous)} → ${money(current)}`;
    if (!item || item.direcao === 'SEM_BASE') return `${amounts} · Sem base anterior para calcular porcentagem`;
    if (item.direcao === 'ESTAVEL') return `${amounts} · Estável`;
    const signal = item.direcao === 'AUMENTO' ? '↑' : '↓';
    const label = item.direcao === 'AUMENTO' ? 'aumento' : 'redução';
    const percent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
      .format(Math.abs(Number(item.percentual)));
    const smallBase = Math.abs(Number(item.percentual)) >= 1000 ? ' · Base anterior pequena' : '';
    return `${amounts} · ${signal} ${percent}% de ${label}${smallBase}`;
  }

  function render(insight) {
    if (!insight) {
      currentInsightId = null;
      currentPeriod = null;
      $('#insight-result').classList.add('hidden');
      return;
    }
    const data = insight.dados_referencia ?? {};
    const current = data.periodo_atual ?? {};
    const previous = data.periodo_anterior ?? {};
    const comparisons = data.comparacoes ?? {};
    const categories = data.categorias_despesas ?? [];
    const unusual = data.movimentacoes_atipicas ?? [];
    const alerts = data.alertas_despesas ?? [];
    currentInsightId = insight.id;
    currentPeriod = current.inicio && current.fim ? { inicio: current.inicio, fim: current.fim } : null;
    $('#insight-view-movements').disabled = !currentPeriod;

    $('#insight-result').classList.remove('hidden');
    $('#insight-title').textContent = insight.titulo;
    $('#insight-message').textContent = current.quantidade != null
      ? `${current.quantidade} lançamento(s) no período. Compare os valores abaixo com ${previous.quantidade ?? 0} lançamento(s) no período anterior; porcentagens altas podem surgir quando o valor anterior era pequeno.`
      : insight.mensagem;
    $('#insight-periods').textContent = `Período atual: ${date(current.inicio)} a ${date(current.fim)} · Anterior: ${date(previous.inicio)} a ${date(previous.fim)}`;
    $('#insight-summary').innerHTML = [
      ['Receitas', current.receitas, 'income'],
      ['Despesas', current.despesas, 'expense'],
      ['Saldo', current.saldo, Number(current.saldo) < 0 ? 'expense' : 'balance'],
    ].map(([label, value, style]) => `<article class="insight-metric ${style}">
      <span>${label}</span><strong>${escape(money(value ?? 0))}</strong>
    </article>`).join('');

    $('#insight-comparisons').innerHTML = [
      ['Receitas', comparisons.receitas, current.receitas, previous.receitas],
      ['Despesas', comparisons.despesas, current.despesas, previous.despesas],
      ['Saldo', comparisons.saldo, current.saldo, previous.saldo],
    ].map(([label, value, now, before]) => `<li><strong>${label}</strong><span>${escape(comparison(value, now, before))}</span></li>`).join('');

    $('#insight-categories').innerHTML = categories.length
      ? categories.slice(0, 5).map((item) => `<li>
          <div><strong>${escape(item.categoria)}</strong><small>${item.quantidade} lançamento(s)</small></div>
          <span>${escape(money(item.total))} · ${Number(item.percentual).toFixed(1)}%</span>
        </li>`).join('')
      : '<li class="insight-empty">Nenhuma despesa registrada no período.</li>';

    $('#insight-anomalies').innerHTML = unusual.length
      ? unusual.map((item) => `<li>
          <div><strong>${escape(item.descricao)}</strong><small>${escape(item.categoria)} · ${date(item.data)}</small></div>
          <span>${escape(money(item.valor))}</span>
        </li>`).join('')
      : '<li class="insight-empty">Nenhuma movimentação atípica foi identificada com os dados disponíveis.</li>';
    $('#insight-alerts').innerHTML = alerts.length
      ? alerts.map((item) => `<li>
          <div><strong>${escape(item.categoria)}</strong><small>${item.percentual_configurado == null ? 'Aumento identificado' : `Limite: ${Number(item.percentual_configurado).toFixed(1)}%`}</small></div>
          <span>${item.percentual_aumento == null ? '' : `↑ ${Number(item.percentual_aumento).toFixed(1)}%`}${item.total_anterior == null || item.total_atual == null ? '' : ` · ${escape(money(item.total_anterior))} para ${escape(money(item.total_atual))}`}</span>
        </li>`).join('')
      : '<li class="insight-empty">Nenhum aumento ultrapassou o percentual configurado.</li>';
    document.querySelectorAll('[data-insight-rating]').forEach((button) => {
      const value = button.dataset.insightRating === 'true';
      button.classList.toggle('active', insight.foi_util === value);
      button.setAttribute('aria-pressed', String(insight.foi_util === value));
    });
    $('#insight-warning').textContent = data.aviso ?? 'Análise automática. Não substitui orientação contábil.';
  }

  function renderHistory() {
    $('#insight-history-empty').classList.toggle('hidden', history.length > 0);
    $('#insight-history').innerHTML = history.map((item) => `<button type="button" data-insight-id="${escape(item.id)}">
      <span><strong>${escape(item.titulo)}</strong><small>${date(item.periodo_inicio)} a ${date(item.periodo_fim)}</small></span>
      <span aria-hidden="true">›</span>
    </button>`).join('');
  }

  async function loadHistory() {
    const session = epoch;
    const result = await api('/api/insights');
    if (session !== epoch) return;
    history = result.insights;
    renderHistory();
  }

  async function loadPreferences() {
    const session = epoch;
    const result = await api('/api/insights/preferencias');
    if (session !== epoch) return;
    $('#alerts-active').checked = result.preferencias.alertas_ativas;
    $('#alerts-expenses').checked = result.preferencias.avisar_aumento !== false;
    $('#alerts-unusual').checked = result.preferencias.avisar_atipicas !== false;
    $('#alerts-percentage').value = result.preferencias.percentual_variacao;
    $('#alerts-minimum').value = result.preferencias.valor_minimo_aumento ?? 0;
  }

  $('#alert-preferences-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const session = epoch;
    const button = $('#alerts-save');
    const error = $('#alerts-error');
    error.textContent = '';
    button.disabled = true;
    try {
      await api('/api/insights/preferencias', {
        method: 'PUT',
        body: JSON.stringify({
          alertas_ativas: $('#alerts-active').checked,
          frequencia: 'INMEDIATA',
          percentual_variacao: Number($('#alerts-percentage').value),
          valor_minimo_aumento: Number($('#alerts-minimum').value),
          avisar_aumento: $('#alerts-expenses').checked,
          avisar_atipicas: $('#alerts-unusual').checked,
        }),
      });
      if (session !== epoch) return;
      window.dispatchEvent(new CustomEvent('campodigital:notifications-refresh'));
      toast('Preferências de alertas salvas.');
    } catch (requestError) {
      if (session !== epoch) return;
      if (requestError.status === 401) onUnauthorized();
      else error.textContent = requestError.message;
    } finally {
      if (session === epoch) button.disabled = false;
    }
  });

  $('#insight-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const session = epoch;
    const button = $('#insight-generate');
    const error = $('#insight-error');
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Analisando…';
    try {
      const result = await api('/api/insights/analisar', {
        method: 'POST',
        body: JSON.stringify({
          inicio: $('#insight-start').value,
          fim: $('#insight-end').value,
        }),
      });
      if (session !== epoch) return;
      render(result.insight);
      await loadHistory();
      window.dispatchEvent(new CustomEvent('campodigital:notifications-refresh'));
      toast('Análise financeira gerada.');
    } catch (requestError) {
      if (session !== epoch) return;
      if (requestError.status === 401) {
        onUnauthorized();
        toast('Sua sessão expirou. Entre novamente.');
        return;
      }
      error.textContent = requestError.message;
    } finally {
      if (session === epoch) {
        button.disabled = false;
        button.textContent = 'Gerar análise';
      }
    }
  });

  $('#insight-history').addEventListener('click', (event) => {
    const button = event.target.closest('[data-insight-id]');
    if (!button) return;
    render(history.find((item) => String(item.id) === button.dataset.insightId));
    $('#insight-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  $('#insight-view-movements').addEventListener('click', () => {
    if (currentPeriod) window.dispatchEvent(new CustomEvent('campodigital:show-insight-movements', { detail: currentPeriod }));
  });

  $('#insight-result').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-insight-rating]');
    if (!button || !currentInsightId) return;
    const session = epoch;
    try {
      const result = await api(`/api/insights/${currentInsightId}/avaliacao`, {
        method: 'PATCH',
        body: JSON.stringify({ util: button.dataset.insightRating === 'true' }),
      });
      if (session !== epoch) return;
      const index = history.findIndex((item) => String(item.id) === String(currentInsightId));
      if (index >= 0) history[index] = result.insight;
      render(result.insight);
      toast('Obrigado pela avaliação.');
    } catch (requestError) {
      if (requestError.status === 401) onUnauthorized();
      else toast(requestError.message);
    }
  });

  return {
    async open(id) {
      let item = history.find((entry) => String(entry.id) === String(id));
      if (!item) {
        await loadHistory();
        item = history.find((entry) => String(entry.id) === String(id));
      }
      if (!item) throw new Error('Esta análise não está mais no histórico recente.');
      render(item);
      $('#insight-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    async start() {
      epoch++;
      const now = new Date();
      $('#insight-start').value = localDate(new Date(now.getFullYear(), now.getMonth(), 1));
      $('#insight-end').value = localDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
      $('#insight-error').textContent = '';
      try {
        await Promise.all([loadHistory(), loadPreferences()]);
        if (history[0]) render(history[0]);
      } catch (error) {
        if (error.status === 401) onUnauthorized();
        else $('#insight-error').textContent = error.message;
      }
    },
    reset() {
      epoch++;
      history = [];
      currentInsightId = null;
      renderHistory();
      render(null);
      $('#insight-form').reset();
      $('#insight-error').textContent = '';
      $('#alerts-error').textContent = '';
    },
  };
}
