export function createFinance({ api, toast, onUnauthorized }) {
  const $ = (selector) => document.querySelector(selector);
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value));
  const displayDate = (value) => value ? value.split('-').reverse().join('/') : '';
  const displayMonth = (value) => {
    const [year, month] = value.split('-').map(Number);
    return new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(year, month - 1, 1))).replace(' de ', ' ');
  };
  const localDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const monthDates = (month) => {
    const [year, number] = month.split('-').map(Number);
    return { desde: `${month}-01`, hasta: localDate(new Date(year, number, 0)) };
  };
  const shiftMonth = (month, offset) => {
    const [year, number] = month.split('-').map(Number);
    const shifted = new Date(year, number - 1 + offset, 1);
    return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
  };
  let categories = [];
  let movements = [];
  let filters = {};
  let page = 1;
  let totalPages = 1;
  let editing = null;
  let pendingDelete = null;
  let aiSuggestion = null;
  let epoch = 0;
  let requestVersion = 0;

  function categoryOptions() {
    const select = $('#movement-category');
    const previous = select.value;
    const type = $('#movement-type').value;
    const available = categories.filter((item) => item.tipo === type && (item.activa
      || (editing && String(editing.categoria_id) === String(item.id) && editing.tipo === type)));
    select.innerHTML = '<option value="">Selecione uma categoria</option>' + available.map((item) =>
      `<option value="${escape(item.id)}">${escape(item.nombre)}${item.activa ? '' : ' (inativa)'}</option>`).join('');
    if (available.some((item) => String(item.id) === previous)) select.value = previous;
    $('#movement-category-help').textContent = available.length
      ? 'A categoria deve corresponder ao tipo do lançamento.'
      : 'Cadastre uma categoria deste tipo na tela Categorias.';

    const filter = $('#filter-category');
    const selected = filter.value;
    const filterType = $('#filter-type').value;
    filter.innerHTML = '<option value="">Todas as categorias</option>' + categories
      .filter((item) => !filterType || item.tipo === filterType)
      .map((item) => `<option value="${escape(item.id)}">${escape(item.nombre)}${item.activa ? '' : ' (inativa)'}</option>`).join('');
    if ([...filter.options].some((option) => option.value === selected)) filter.value = selected;
  }

  function resetForm() {
    editing = null;
    $('#movement-form').reset();
    $('#movement-date').value = localDate(new Date());
    $('#movement-form-title').textContent = 'Nova movimentação';
    $('#movement-save').textContent = 'Salvar movimentação';
    $('#movement-save').disabled = false;
    $('#movement-cancel').disabled = false;
    $('#movement-cancel').classList.add('hidden');
    $('#movement-error').textContent = '';
    $('#invoice-image').value = '';
    $('#invoice-analyze').disabled = false;
    $('#invoice-status').className = '';
    $('#invoice-status').textContent = 'A leitura cria um rascunho. Confira os dados e salve manualmente.';
    clearSuggestion();
    categoryOptions();
  }

  function clearSuggestion(message = 'A sugestão é opcional e pode ser alterada antes de salvar.') {
    aiSuggestion = null;
    const status = $('#movement-ai-status');
    status.textContent = message;
    status.className = '';
  }

  async function suggestCategory() {
    const button = $('#movement-suggest-category');
    const status = $('#movement-ai-status');
    button.disabled = true;
    status.className = '';
    status.textContent = 'Analisando a descrição…';
    try {
      const result = await api('/api/ia/sugerir-categoria', {
        method: 'POST',
        body: JSON.stringify({
          descripcion: $('#movement-description').value,
          tipo: $('#movement-type').value,
        }),
      });
      const option = [...$('#movement-category').options]
        .find((item) => item.value === String(result.categoria.id));
      if (!option) throw new Error('A categoria sugerida não está disponível no formulário.');
      $('#movement-category').value = String(result.categoria.id);
      aiSuggestion = result.gerada_por_ia ? {
        categoria_sugerida_id: result.categoria.id,
        confianza_ia: result.confianca,
      } : null;
      status.className = 'ai-success';
      status.textContent = !result.gerada_por_ia
        ? `Categoria identificada na descrição: “${result.categoria.nombre}”. Você pode alterar antes de salvar.`
        : result.aprendeu_com_correcao
        ? `Sugestão personalizada: “${result.categoria.nombre}” (${Number(result.confianca).toFixed(1)}%), com base em uma correção anterior.`
        : `IA sugeriu “${result.categoria.nombre}” (${Number(result.confianca).toFixed(1)}%). Você pode alterar antes de salvar.`;
    } catch (error) {
      aiSuggestion = null;
      status.className = 'ai-error';
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function analyzeInvoice() {
    const file = $('#invoice-image').files[0];
    const status = $('#invoice-status');
    const button = $('#invoice-analyze');
    if (editing) {
      status.className = 'ai-error';
      status.textContent = 'A leitura do comprovante está disponível ao criar um novo lançamento.';
      return;
    }
    if (!file) {
      status.className = 'ai-error';
      status.textContent = 'Escolha ou tire uma foto do comprovante primeiro.';
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      status.className = 'ai-error';
      status.textContent = 'Use uma imagem JPEG, PNG ou WebP de até 5 MB.';
      return;
    }

    button.disabled = true;
    status.className = '';
    status.textContent = 'Lendo a imagem e identificando os dados…';
    try {
      const result = await api('/api/ia/analisar-comprovante', {
        method: 'POST',
        headers: { 'content-type': file.type },
        body: file,
      });
      const draft = result.movimentacao;
      $('#movement-type').value = draft.tipo;
      categoryOptions();
      $('#movement-date').value = draft.fecha;
      $('#movement-value').value = draft.valor;
      $('#movement-description').value = draft.descricao;
      $('#movement-category').value = draft.categoria ? String(draft.categoria.id) : '';
      aiSuggestion = draft.categoria_sugerida_id ? {
        categoria_sugerida_id: draft.categoria_sugerida_id,
        confianza_ia: draft.confianza_ia,
      } : null;

      const needsReview = result.campos_para_conferir?.length
        ? ` Não identificados: ${result.campos_para_conferir.join(', ')}.` : '';
      const confidence = Number(result.confianca_leitura ?? 0);
      const reviewWarning = confidence < 80 ? ' A leitura teve baixa confiança; confira tudo com atenção.' : '';
      status.className = result.aviso_categoria ? '' : 'ai-success';
      status.textContent = `${result.aviso} Esta movimentação ainda não foi cadastrada: confira os campos e clique em “Salvar movimentação”. Confiança da leitura: ${confidence.toFixed(0)}%.${needsReview}${reviewWarning}${result.aviso_categoria ? ` ${result.aviso_categoria}` : ''}`;
      $('#movement-ai-status').textContent = draft.categoria
        ? (draft.confianza_ia == null
          ? `Categoria identificada na descrição: “${draft.categoria.nombre}”. Revise ou altere antes de salvar.`
          : `IA sugeriu “${draft.categoria.nombre}” (${Number(draft.confianza_ia).toFixed(1)}%). Revise ou altere antes de salvar.`)
        : 'Escolha uma categoria manualmente ou solicite a sugestão de IA.';
      $('#movement-ai-status').className = draft.categoria ? 'ai-success' : '';
      $('#movement-description').focus();
    } catch (error) {
      status.className = 'ai-error';
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  function readFilters() {
    return { desde: $('#filter-from').value, hasta: $('#filter-to').value,
      tipo: $('#filter-type').value, categoria_id: $('#filter-category').value };
  }

  function render(result) {
    movements = result.movimientos;
    totalPages = result.paginacion.total_paginas;
    const { resumen } = result;
    $('#total-income').textContent = money(resumen.total_ingresos);
    $('#total-expense').textContent = money(resumen.total_gastos);
    $('#total-balance').textContent = money(resumen.saldo);
    $('#total-balance').classList.toggle('negative', Number(resumen.saldo) < 0);
    const period = filters.desde || filters.hasta
      ? `${displayDate(filters.desde) || 'Início'} até ${displayDate(filters.hasta) || 'sem data final'}`
      : 'Todo o período';
    $('#period-label').textContent = period;
    const type = filters.tipo ? (filters.tipo === 'INGRESO' ? 'Receitas' : 'Despesas') : '';
    const category = categories.find((item) => String(item.id) === filters.categoria_id);
    $('#dashboard-context').textContent = `${resumen.cantidad} lançamento(s) no período${type ? ` · ${type}` : ''}${category ? ` · ${category.nombre}` : ''}. Totais de todas as páginas.`;
    $('#movement-count').textContent = `${resumen.cantidad} lançamento(s)`;
    $('#movement-empty').classList.toggle('hidden', movements.length > 0);
    $('#movement-table-wrap').classList.toggle('hidden', movements.length === 0);
    $('#movement-rows').innerHTML = movements.map((item) => `<tr>
      <td>${escape(displayDate(item.fecha))}</td>
      <td class="movement-description">${escape(item.descripcion)}</td>
      <td>${escape(item.categoria)}${item.categoria_activa ? '' : ' (inativa)'}</td>
      <td><span class="type-badge ${item.tipo === 'INGRESO' ? 'income' : 'expense'}">${item.tipo === 'INGRESO' ? 'Receita' : 'Despesa'}</span></td>
      <td class="money-cell">${escape(money(item.valor))}</td>
      <td><div class="row-actions"><button type="button" data-edit-movement="${escape(item.id)}">Editar</button><button type="button" class="danger-link" data-delete-movement="${escape(item.id)}">Excluir</button></div></td>
    </tr>`).join('');
    $('#movement-page').textContent = `Página ${page} de ${totalPages}`;
    $('#movement-prev').disabled = page <= 1;
    $('#movement-next').disabled = page >= totalPages;
  }

  function renderCharts(result, evolutionRows) {
    const categoryMax = Math.max(0, ...result.categorias.map((item) => Number(item.total)));
    $('#category-chart-empty').classList.toggle('hidden', result.categorias.length > 0);
    $('#category-chart').innerHTML = result.categorias.map((item) => {
      const percent = categoryMax ? (Number(item.total) / categoryMax) * 100 : 0;
      const type = item.tipo === 'INGRESO' ? 'income' : 'expense';
      const typeLabel = item.tipo === 'INGRESO' ? 'Receita' : 'Despesa';
      return `<div class="category-bar-item" role="listitem" aria-label="${escape(item.categoria)}: ${escape(money(item.total))}, ${typeLabel}">
        <div class="category-bar-label"><span>${escape(item.categoria)}</span><strong>${escape(money(item.total))}</strong></div>
        <div class="category-bar-track" aria-hidden="true"><span class="${type}" style="width:${percent.toFixed(2)}%"></span></div>
        <small>${typeLabel} · ${item.cantidad} lançamento(s)</small>
      </div>`;
    }).join('');

    const endMonth = $('#selected-month').value || filters.hasta?.slice(0, 7)
      || evolutionRows.at(-1)?.periodo || localDate(new Date()).slice(0, 7);
    const byMonth = new Map(evolutionRows.map((item) => [item.periodo, item]));
    const periods = Array.from({ length: 6 }, (_, index) => {
      const periodo = shiftMonth(endMonth, index - 5);
      return byMonth.get(periodo) ?? { periodo, total_ingresos: '0', total_gastos: '0', saldo: '0' };
    });
    $('#evolution-label').textContent = `Seis meses até ${displayMonth(endMonth)}; meses sem registros aparecem zerados.`;
    const periodMax = Math.max(0, ...periods.flatMap((item) =>
      [Number(item.total_ingresos), Number(item.total_gastos)]));
    $('#period-chart-empty').classList.toggle('hidden', periodMax > 0);
    $('#period-chart').innerHTML = periodMax ? periods.map((item) => {
      const income = Number(item.total_ingresos);
      const expense = Number(item.total_gastos);
      const incomeHeight = periodMax ? Math.max(income > 0 ? 2 : 0, (income / periodMax) * 100) : 0;
      const expenseHeight = periodMax ? Math.max(expense > 0 ? 2 : 0, (expense / periodMax) * 100) : 0;
      return `<div class="period-group" role="listitem" aria-label="${escape(displayMonth(item.periodo))}: receitas ${escape(money(income))}, despesas ${escape(money(expense))}, saldo ${escape(money(item.saldo))}">
        <div class="period-bars" aria-hidden="true">
          <span class="period-bar income" style="height:${incomeHeight.toFixed(2)}%" title="Receitas: ${escape(money(income))}"></span>
          <span class="period-bar expense" style="height:${expenseHeight.toFixed(2)}%" title="Despesas: ${escape(money(expense))}"></span>
        </div>
        <strong>${escape(displayMonth(item.periodo))}</strong><small>Saldo ${escape(money(item.saldo))}</small>
      </div>`;
    }).join('') : '';
  }

  async function refresh() {
    const version = ++requestVersion;
    const session = epoch;
    $('#movement-list-error').textContent = '';
    $('#movement-loading').classList.remove('hidden');
    $('#movement-results').classList.add('hidden');
    for (const id of ['total-income', 'total-expense', 'total-balance']) $(`#${id}`).textContent = '…';
    try {
      const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      query.set('pagina', String(page));
      const evolutionQuery = new URLSearchParams(query);
      const endMonth = $('#selected-month').value || filters.hasta?.slice(0, 7)
        || filters.desde?.slice(0, 7);
      if (endMonth) {
        evolutionQuery.set('desde', `${shiftMonth(endMonth, -5)}-01`);
        evolutionQuery.set('hasta', monthDates(endMonth).hasta);
      }
      const [result, charts, evolution] = await Promise.all([
        api(`/api/movimientos?${query}`),
        api(`/api/movimientos/graficos?${query}`),
        endMonth ? api(`/api/movimientos/graficos?${evolutionQuery}`) : Promise.resolve(null),
      ]);
      if (version !== requestVersion || session !== epoch) return;
      if (page > result.paginacion.total_paginas) {
        page = result.paginacion.total_paginas;
        return await refresh();
      }
      render(result);
      renderCharts(charts, evolution?.periodos ?? charts.periodos);
      $('#movement-results').classList.remove('hidden');
    } catch (error) {
      if (version !== requestVersion || session !== epoch) return;
      if (error.status === 401) { onUnauthorized(); toast('Sua sessão expirou. Entre novamente.'); return; }
      $('#movement-list-error').textContent = error.message;
      $('#dashboard-context').textContent = 'Não foi possível carregar os totais. Tente novamente em Movimentações.';
      $('#category-chart').replaceChildren();
      $('#period-chart').replaceChildren();
      $('#category-chart-empty').classList.remove('hidden');
      $('#period-chart-empty').classList.remove('hidden');
      for (const id of ['total-income', 'total-expense', 'total-balance']) $(`#${id}`).textContent = '—';
    } finally {
      if (version === requestVersion && session === epoch) $('#movement-loading').classList.add('hidden');
    }
  }

  async function save(event) {
    event.preventDefault();
    if ($('#movement-save').disabled) return;
    const session = epoch;
    const id = editing?.id;
    $('#movement-error').textContent = '';
    $('#movement-save').disabled = true;
    $('#movement-cancel').disabled = true;
    try {
      const response = await api(id ? `/api/movimientos/${id}` : '/api/movimientos', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify({ tipo: $('#movement-type').value, categoria_id: $('#movement-category').value,
          descripcion: $('#movement-description').value, valor: $('#movement-value').value,
          fecha: $('#movement-date').value, ...(aiSuggestion ?? {}) }),
      });
      if (session !== epoch) return;
      const saved = response.movimiento;
      const hiddenByFilters = (filters.desde && saved.fecha < filters.desde)
        || (filters.hasta && saved.fecha > filters.hasta)
        || (filters.tipo && saved.tipo !== filters.tipo)
        || (filters.categoria_id && String(saved.categoria_id) !== filters.categoria_id);
      if (hiddenByFilters) {
        $('#selected-month').value = saved.fecha.slice(0, 7);
        const month = monthDates($('#selected-month').value);
        $('#filter-from').value = month.desde;
        $('#filter-to').value = month.hasta;
        $('#filter-type').value = '';
        categoryOptions();
        $('#filter-category').value = '';
        filters = readFilters();
      }
      page = 1;
      resetForm();
      await refresh();
      if (session === epoch) toast(`${id ? 'Movimentação atualizada.' : 'Movimentação cadastrada.'}${hiddenByFilters ? ` Exibindo ${displayMonth(saved.fecha.slice(0, 7))}.` : ''}`);
    } catch (error) {
      if (session !== epoch) return;
      if (error.status === 401) { onUnauthorized(); toast('Sua sessão expirou. Entre novamente.'); return; }
      $('#movement-error').textContent = error.message;
    } finally {
      if (session === epoch) {
        $('#movement-save').disabled = false;
        $('#movement-cancel').disabled = false;
      }
    }
  }

  $('#movement-form').addEventListener('submit', save);
  $('#movement-suggest-category').addEventListener('click', suggestCategory);
  $('#invoice-analyze').addEventListener('click', analyzeInvoice);
  $('#movement-cancel').addEventListener('click', resetForm);
  $('#movement-type').addEventListener('change', () => { clearSuggestion(); categoryOptions(); });
  $('#movement-description').addEventListener('input', () => {
    if (aiSuggestion) clearSuggestion('Descrição alterada. Solicite uma nova sugestão se desejar.');
  });
  $('#movement-category').addEventListener('change', () => {
    if (aiSuggestion && String(aiSuggestion.categoria_sugerida_id) !== $('#movement-category').value) {
      $('#movement-ai-status').textContent = 'Você alterou a categoria sugerida pela IA. A correção será registrada.';
    }
  });
  $('#filter-type').addEventListener('change', categoryOptions);
  $('#movement-filters').addEventListener('submit', (event) => {
    event.preventDefault();
    if ($('#filter-from').value && $('#filter-to').value && $('#filter-from').value > $('#filter-to').value) {
      $('#movement-list-error').textContent = 'A data inicial deve ser anterior ou igual à data final.';
      return;
    }
    $('#selected-month').value = '';
    filters = readFilters(); page = 1; refresh();
  });
  $('#movement-clear-filters').addEventListener('click', () => {
    $('#movement-filters').reset(); $('#selected-month').value = '';
    categoryOptions(); filters = readFilters(); page = 1; refresh();
  });
  function chooseMonth(month) {
    if (!/^\d{4}-\d{2}$/.test(month) || month < '1000-01' || month > '9999-12') return;
    $('#selected-month').value = month;
    const dates = monthDates(month);
    $('#filter-from').value = dates.desde;
    $('#filter-to').value = dates.hasta;
    filters = readFilters(); page = 1; refresh();
  }
  $('#selected-month').addEventListener('change', (event) => chooseMonth(event.target.value));
  const activeMonth = () => $('#selected-month').value || filters.hasta?.slice(0, 7)
    || localDate(new Date()).slice(0, 7);
  for (const suffix of ['', '-list']) {
    $(`#month-previous${suffix}`).addEventListener('click', () => chooseMonth(shiftMonth(activeMonth(), -1)));
    $(`#month-next${suffix}`).addEventListener('click', () => chooseMonth(shiftMonth(activeMonth(), 1)));
    $(`#month-current${suffix}`).addEventListener('click', () => chooseMonth(localDate(new Date()).slice(0, 7)));
  }
  $('#movement-retry').addEventListener('click', refresh);
  $('#movement-prev').addEventListener('click', () => { if (page > 1) { page--; refresh(); } });
  $('#movement-next').addEventListener('click', () => { if (page < totalPages) { page++; refresh(); } });
  $('#movement-rows').addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit-movement]');
    const remove = event.target.closest('[data-delete-movement]');
    const item = movements.find((entry) => String(entry.id) === (edit?.dataset.editMovement ?? remove?.dataset.deleteMovement));
    if (!item || $('#movement-save').disabled) return;
    if (edit) {
      editing = item;
      $('#movement-type').value = item.tipo; categoryOptions();
      $('#movement-category').value = String(item.categoria_id);
      $('#movement-date').value = item.fecha;
      $('#movement-value').value = item.valor;
      $('#movement-description').value = item.descripcion ?? '';
      aiSuggestion = item.categoria_sugerida_id ? {
        categoria_sugerida_id: item.categoria_sugerida_id,
        confianza_ia: item.confianza_ia,
      } : null;
      $('#movement-ai-status').className = aiSuggestion ? 'ai-success' : '';
      $('#movement-ai-status').textContent = aiSuggestion
        ? `Este lançamento teve sugestão da IA (${Number(item.confianza_ia).toFixed(1)}%).`
        : 'A sugestão é opcional e pode ser alterada antes de salvar.';
      $('#movement-form-title').textContent = 'Editar movimentação';
      $('#movement-save').textContent = 'Salvar alterações';
      $('#movement-cancel').classList.remove('hidden');
      $('#movement-error').textContent = '';
      $('#movement-description').focus();
    } else {
      pendingDelete = item;
      $('#movement-delete-description').textContent = `${item.descripcion} · ${money(item.valor)}`;
      $('#movement-delete-error').textContent = '';
      $('#movement-delete-confirm').disabled = false;
      $('#movement-delete-dialog').showModal();
    }
  });
  $('#movement-delete-confirm').addEventListener('click', async () => {
    if (!pendingDelete || $('#movement-delete-confirm').disabled) return;
    const session = epoch;
    const item = pendingDelete;
    $('#movement-delete-confirm').disabled = true;
    try {
      await api(`/api/movimientos/${item.id}`, { method: 'DELETE' });
      if (session !== epoch) return;
      $('#movement-delete-dialog').close();
      pendingDelete = null;
      if (String(editing?.id) === String(item.id)) resetForm();
      toast('Movimentação excluída.');
      await refresh();
    } catch (error) {
      if (session !== epoch) return;
      if (error.status === 401) { onUnauthorized(); toast('Sua sessão expirou. Entre novamente.'); return; }
      $('#movement-delete-error').textContent = error.message;
    } finally {
      if (session === epoch) $('#movement-delete-confirm').disabled = false;
    }
  });

  return {
    setCategories(items) { categories = items; categoryOptions(); },
    showPeriod(inicio, fim) {
      $('#filter-from').value = inicio;
      $('#filter-to').value = fim;
      $('#filter-type').value = '';
      categoryOptions();
      $('#filter-category').value = '';
      $('#selected-month').value = '';
      filters = readFilters(); page = 1;
      return refresh();
    },
    async start() {
      epoch++;
      page = 1;
      $('#movement-filters').reset();
      const now = new Date();
      $('#selected-month').value = localDate(now).slice(0, 7);
      const dates = monthDates($('#selected-month').value);
      $('#filter-from').value = dates.desde;
      $('#filter-to').value = dates.hasta;
      filters = readFilters(); resetForm();
      await refresh();
    },
    reset() {
      epoch++; requestVersion++;
      movements = []; categories = []; editing = null; pendingDelete = null;
      $('#movement-rows').replaceChildren();
      $('#movement-results').classList.add('hidden');
      $('#category-chart').replaceChildren();
      $('#period-chart').replaceChildren();
      $('#movement-delete-dialog').close();
      resetForm();
      for (const id of ['total-income', 'total-expense', 'total-balance']) $(`#${id}`).textContent = '—';
    },
  };
}
