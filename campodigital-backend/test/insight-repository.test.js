import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createInsightRepository } from '../src/insights/insight.repository.js';

test('análise armazenada no MySQL devolve os dados usados pelos cartões e comparações', async () => {
  const reference = { periodo_atual: { receitas: '31000.00', despesas: '18340.00', saldo: '12660.00' } };
  const database = { async execute(sql, parameters) {
    assert.match(sql, /datos_referencia/);
    assert.deepEqual(parameters, [12, 7]);
    return [[{ id: 12, titulo: 'Novembro', mensagem: 'Resumo',
      datos_referencia: JSON.stringify(reference), es_sugerencia: 1 }]];
  } };
  const result = await createInsightRepository(database).findOwned(7, 12);
  assert.deepEqual(result.dados_referencia, reference);
  assert.equal(result.mensagem, 'Resumo');
});
