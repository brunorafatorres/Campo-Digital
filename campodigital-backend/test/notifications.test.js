import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildNotifications } from '../src/insights/notification.presenter.js';

const row = (id) => ({
  id,
  periodo_inicio: '2026-11-01', periodo_fin: '2026-11-30',
  criado_em: '2026-12-01T02:10:00Z',
  datos_referencia: {
    alertas_despesas: [{ categoria_id: 8, categoria: 'Combustível',
      percentual_aumento: 110, percentual_configurado: 20,
      total_anterior: '1000.00', total_atual: '2100.00' }],
    movimentacoes_atipicas: [{ id: 91, categoria: 'Combustível',
      descricao: 'Compra elevada de combustível', valor: '500.00', media_historica: '100.00' }],
  },
});

test('alertas mostram valores, categoria, motivo e evitam repetição ao analisar novamente', () => {
  const notifications = buildNotifications([row(3), row(2)]);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[0].insight_id, 3);
  assert.match(notifications[0].mensagem, /R\$\s?1\.000,00 para R\$\s?2\.100,00/);
  assert.match(notifications[0].mensagem, /limite configurado era 20,0%/);
  assert.match(notifications[1].mensagem, /média histórica de R\$\s?100,00/);
});

test('alertas antigos sem valores não apresentam NaN', () => {
  const notifications = buildNotifications([{ ...row(4), datos_referencia: JSON.stringify({
    alertas_despesas: [{ categoria: 'Fertilizantes', percentual_aumento: 35 }],
  }) }]);
  assert.equal(notifications.length, 1);
  assert.match(notifications[0].mensagem, /Fertilizantes/);
  assert.doesNotMatch(notifications[0].mensagem, /NaN|undefined/);
});

test('produtor pode ocultar alertas atípicos ou aumentos pequenos', () => {
  assert.equal(buildNotifications([row(5)], { avisar_atipicas: false, valor_minimo_aumento: 1200 }).length, 0);
  const onlyUnusual = buildNotifications([row(5)], { avisar_aumento: false });
  assert.equal(onlyUnusual.length, 1);
  assert.equal(onlyUnusual[0].tipo, 'ATIPICA');
  assert.deepEqual(buildNotifications([row(5)], { alertas_ativas: false }), []);
});
