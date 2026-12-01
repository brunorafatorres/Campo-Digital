CREATE TABLE IF NOT EXISTS usuarios (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  telefone VARCHAR(24) NULL,
  nome_propriedade VARCHAR(120) NULL,
  localidade VARCHAR(120) NULL,
  password_hash VARCHAR(255) NOT NULL,
  rol ENUM('PRODUCTOR', 'ADMIN') NOT NULL DEFAULT 'PRODUCTOR',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_usuarios_email (email)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS actividades_productivas (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  descripcion VARCHAR(500) NULL,
  tipo_producao VARCHAR(80) NULL,
  produtos_trabalhados VARCHAR(180) NULL,
  porte_producao ENUM('PEQUENA', 'MEDIA', 'GRANDE') NULL,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_actividades_usuario_nombre (usuario_id, nombre),
  CONSTRAINT fk_actividades_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS categorias_financieras (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NULL,
  nombre VARCHAR(100) NOT NULL,
  tipo ENUM('INGRESO', 'GASTO') NOT NULL,
  es_sistema BOOLEAN NOT NULL DEFAULT FALSE,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  propietario_clave BIGINT UNSIGNED
    GENERATED ALWAYS AS (COALESCE(usuario_id, 0)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uk_categorias_propietario_nombre_tipo (propietario_clave, nombre, tipo),
  KEY idx_categorias_usuario_tipo (usuario_id, tipo),
  CONSTRAINT ck_categorias_propietario
    CHECK (
      (es_sistema = TRUE AND usuario_id IS NULL)
      OR (es_sistema = FALSE AND usuario_id IS NOT NULL)
    ),
  CONSTRAINT fk_categorias_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS movimientos_financieros (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  actividad_productiva_id BIGINT UNSIGNED NULL,
  categoria_id BIGINT UNSIGNED NOT NULL,
  tipo ENUM('INGRESO', 'GASTO') NOT NULL,
  valor DECIMAL(15, 2) NOT NULL,
  fecha DATE NOT NULL,
  descripcion VARCHAR(500) NULL,
  categoria_sugerida_id BIGINT UNSIGNED NULL,
  confianza_ia DECIMAL(5, 2) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_movimientos_usuario_fecha (usuario_id, fecha DESC),
  KEY idx_movimientos_usuario_tipo_fecha (usuario_id, tipo, fecha DESC),
  KEY idx_movimientos_categoria (categoria_id),
  CONSTRAINT ck_movimientos_valor_positivo CHECK (valor > 0),
  CONSTRAINT fk_movimientos_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE,
  CONSTRAINT fk_movimientos_actividad
    FOREIGN KEY (actividad_productiva_id) REFERENCES actividades_productivas (id)
    ON UPDATE RESTRICT
    ON DELETE SET NULL,
  CONSTRAINT fk_movimientos_categoria
    FOREIGN KEY (categoria_id) REFERENCES categorias_financieras (id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT,
  CONSTRAINT fk_movimientos_categoria_sugerida
    FOREIGN KEY (categoria_sugerida_id) REFERENCES categorias_financieras (id)
    ON UPDATE RESTRICT
    ON DELETE SET NULL,
  CONSTRAINT ck_movimientos_confianza_ia
    CHECK (confianza_ia IS NULL OR confianza_ia BETWEEN 0 AND 100)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS insights_financieros (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  periodo_inicio DATE NOT NULL,
  periodo_fin DATE NOT NULL,
  tipo ENUM('ALERTA', 'TENDENCIA', 'RECOMENDACION', 'RESUMEN') NOT NULL DEFAULT 'RESUMEN',
  titulo VARCHAR(140) NULL,
  mensaje TEXT NOT NULL,
  datos_referencia JSON NULL,
  es_sugerencia BOOLEAN NOT NULL DEFAULT TRUE,
  foi_util BOOLEAN NULL,
  avaliado_em TIMESTAMP NULL,
  leido_en TIMESTAMP NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_insights_usuario_periodo (usuario_id, periodo_inicio, periodo_fin),
  KEY idx_insights_usuario_creado (usuario_id, creado_en),
  CONSTRAINT fk_insights_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE,
  CONSTRAINT ck_insights_periodo CHECK (periodo_fin >= periodo_inicio)
) ENGINE = InnoDB;

CREATE TABLE IF NOT EXISTS preferencias_alertas (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id BIGINT UNSIGNED NOT NULL,
  alertas_activas BOOLEAN NOT NULL DEFAULT TRUE,
  frecuencia ENUM('INMEDIATA', 'DIARIA', 'SEMANAL', 'MENSUAL') NOT NULL DEFAULT 'SEMANAL',
  porcentaje_variacion DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  valor_minimo_aumento DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  avisar_aumento BOOLEAN NOT NULL DEFAULT TRUE,
  avisar_atipicas BOOLEAN NOT NULL DEFAULT TRUE,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_preferencias_usuario (usuario_id),
  CONSTRAINT fk_preferencias_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE,
  CONSTRAINT ck_preferencias_variacao
    CHECK (porcentaje_variacion > 0 AND porcentaje_variacion <= 100)
) ENGINE = InnoDB;

-- Compatibilidade com o esquema elaborado na primeira etapa do TCC.
-- CREATE TABLE IF NOT EXISTS não altera tabelas que já existiam. Por isso,
-- instalações anteriores podem possuir activo/es_global e não possuir as
-- colunas activa/es_sistema usadas pela aplicação atual.
SET @schema_name = DATABASE();

SET @has_minimum_increase = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'preferencias_alertas'
     AND COLUMN_NAME = 'valor_minimo_aumento'
);
SET @sql = IF(@has_minimum_increase = 0,
  'ALTER TABLE preferencias_alertas ADD COLUMN valor_minimo_aumento DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER porcentaje_variacion', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;

SET @has_expense_notifications = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'preferencias_alertas'
     AND COLUMN_NAME = 'avisar_aumento'
);
SET @sql = IF(@has_expense_notifications = 0,
  'ALTER TABLE preferencias_alertas ADD COLUMN avisar_aumento BOOLEAN NOT NULL DEFAULT TRUE AFTER valor_minimo_aumento', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;

SET @has_unusual_notifications = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'preferencias_alertas'
     AND COLUMN_NAME = 'avisar_atipicas'
);
SET @sql = IF(@has_unusual_notifications = 0,
  'ALTER TABLE preferencias_alertas ADD COLUMN avisar_atipicas BOOLEAN NOT NULL DEFAULT TRUE AFTER avisar_aumento', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;

SET @has_phone = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'telefone'
);
SET @sql = IF(@has_phone = 0,
  'ALTER TABLE usuarios ADD COLUMN telefone VARCHAR(24) NULL AFTER email', 'SELECT 1');
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_property = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'nome_propriedade'
);
SET @sql = IF(@has_property = 0,
  'ALTER TABLE usuarios ADD COLUMN nome_propriedade VARCHAR(120) NULL AFTER telefone', 'SELECT 1');
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_location = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'localidade'
);
SET @sql = IF(@has_location = 0,
  'ALTER TABLE usuarios ADD COLUMN localidade VARCHAR(120) NULL AFTER nome_propriedade', 'SELECT 1');
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_insight_rating = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'insights_financieros'
     AND COLUMN_NAME = 'foi_util'
);
SET @sql = IF(
  @has_insight_rating = 0,
  'ALTER TABLE insights_financieros ADD COLUMN foi_util BOOLEAN NULL AFTER es_sugerencia',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_insight_rating_date = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'insights_financieros'
     AND COLUMN_NAME = 'avaliado_em'
);
SET @sql = IF(
  @has_insight_rating_date = 0,
  'ALTER TABLE insights_financieros ADD COLUMN avaliado_em TIMESTAMP NULL AFTER foi_util',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_activity_active = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'actividades_productivas'
     AND COLUMN_NAME = 'activa'
);
SET @sql = IF(
  @has_activity_active = 0,
  'ALTER TABLE actividades_productivas ADD COLUMN activa BOOLEAN NOT NULL DEFAULT TRUE AFTER descripcion',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_production_type = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'actividades_productivas' AND COLUMN_NAME = 'tipo_producao');
SET @sql = IF(@has_production_type = 0, 'ALTER TABLE actividades_productivas ADD COLUMN tipo_producao VARCHAR(80) NULL AFTER descripcion', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;
SET @has_products = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'actividades_productivas' AND COLUMN_NAME = 'produtos_trabalhados');
SET @sql = IF(@has_products = 0, 'ALTER TABLE actividades_productivas ADD COLUMN produtos_trabalhados VARCHAR(180) NULL AFTER tipo_producao', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;
SET @has_production_size = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @schema_name AND TABLE_NAME = 'actividades_productivas' AND COLUMN_NAME = 'porte_producao');
SET @sql = IF(@has_production_size = 0, 'ALTER TABLE actividades_productivas ADD COLUMN porte_producao ENUM(''PEQUENA'', ''MEDIA'', ''GRANDE'') NULL AFTER produtos_trabalhados', 'SELECT 1');
PREPARE migration_statement FROM @sql; EXECUTE migration_statement; DEALLOCATE PREPARE migration_statement;

SET @has_system_flag = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'categorias_financieras'
     AND COLUMN_NAME = 'es_sistema'
);
SET @sql = IF(
  @has_system_flag = 0,
  'ALTER TABLE categorias_financieras ADD COLUMN es_sistema BOOLEAN NOT NULL DEFAULT FALSE AFTER tipo',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_category_active = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'categorias_financieras'
     AND COLUMN_NAME = 'activa'
);
SET @sql = IF(
  @has_category_active = 0,
  'ALTER TABLE categorias_financieras ADD COLUMN activa BOOLEAN NOT NULL DEFAULT TRUE AFTER es_sistema',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_legacy_global = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'categorias_financieras'
     AND COLUMN_NAME = 'es_global'
);
SET @sql = IF(
  @has_legacy_global > 0,
  'UPDATE categorias_financieras SET es_sistema = es_global',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_legacy_active = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'categorias_financieras'
     AND COLUMN_NAME = 'activo'
);
SET @sql = IF(
  @has_legacy_active > 0,
  'UPDATE categorias_financieras SET activa = activo',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_suggested_category = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'movimientos_financieros'
     AND COLUMN_NAME = 'categoria_sugerida_id'
);
SET @sql = IF(
  @has_suggested_category = 0,
  'ALTER TABLE movimientos_financieros ADD COLUMN categoria_sugerida_id BIGINT UNSIGNED NULL AFTER fecha',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @has_ai_confidence = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = @schema_name
     AND TABLE_NAME = 'movimientos_financieros'
     AND COLUMN_NAME = 'confianza_ia'
);
SET @sql = IF(
  @has_ai_confidence = 0,
  'ALTER TABLE movimientos_financieros ADD COLUMN confianza_ia DECIMAL(5,2) NULL AFTER categoria_sugerida_id',
  'SELECT 1'
);
PREPARE migration_statement FROM @sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

-- Traduz nomes conhecidos das categorias existentes sem alterar IDs nem lançamentos.
UPDATE categorias_financieras AS antiga
LEFT JOIN categorias_financieras AS traduzida
  ON traduzida.usuario_id <=> antiga.usuario_id AND traduzida.tipo = antiga.tipo
  AND traduzida.id <> antiga.id
  AND traduzida.nombre = CASE antiga.nombre
    WHEN 'Venta de producción' THEN 'Venda de produção'
    WHEN 'Venta de produção' THEN 'Venda de produção'
    WHEN 'Venta de grãos' THEN 'Venda de grãos'
    WHEN 'Otros ingresos' THEN 'Outras receitas'
    WHEN 'Otros gastos' THEN 'Outras despesas'
    WHEN 'Mano de obra' THEN 'Mão de obra'
    ELSE antiga.nombre END
SET antiga.nombre = CASE
  WHEN traduzida.id IS NULL THEN CASE antiga.nombre
    WHEN 'Venta de producción' THEN 'Venda de produção'
    WHEN 'Venta de produção' THEN 'Venda de produção'
    WHEN 'Venta de grãos' THEN 'Venda de grãos'
    WHEN 'Otros ingresos' THEN 'Outras receitas'
    WHEN 'Otros gastos' THEN 'Outras despesas'
    WHEN 'Mano de obra' THEN 'Mão de obra'
    ELSE antiga.nombre END
  ELSE CASE antiga.nombre
    WHEN 'Venta de producción' THEN 'Venda de produção (histórico)'
    WHEN 'Venta de produção' THEN 'Venda de produção (histórico)'
    WHEN 'Venta de grãos' THEN 'Venda de grãos (histórico)'
    WHEN 'Otros ingresos' THEN 'Outras receitas (histórico)'
    WHEN 'Otros gastos' THEN 'Outras despesas (histórico)'
    WHEN 'Mano de obra' THEN 'Mão de obra (histórico)'
    ELSE antiga.nombre END
  END
WHERE antiga.nombre IN ('Venta de producción', 'Venta de produção', 'Venta de grãos',
  'Otros ingresos', 'Otros gastos', 'Mano de obra');

SET @seed_sql = IF(
  @has_legacy_global > 0,
  'INSERT IGNORE INTO categorias_financieras (usuario_id, nombre, tipo, es_sistema, es_global) VALUES
    (NULL, ''Venda de producao'', ''INGRESO'', TRUE, TRUE),
    (NULL, ''Outras receitas'', ''INGRESO'', TRUE, TRUE),
    (NULL, ''Sementes e mudas'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Racao e alimentacao animal'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Combustivel'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Fertilizantes e insumos'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Manutencao de equipamentos'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Transporte'', ''GASTO'', TRUE, TRUE),
    (NULL, ''Outros gastos'', ''GASTO'', TRUE, TRUE)',
  'INSERT IGNORE INTO categorias_financieras (usuario_id, nombre, tipo, es_sistema) VALUES
    (NULL, ''Venda de produção'', ''INGRESO'', TRUE),
    (NULL, ''Outras receitas'', ''INGRESO'', TRUE),
    (NULL, ''Insumos'', ''GASTO'', TRUE),
    (NULL, ''Transporte'', ''GASTO'', TRUE),
    (NULL, ''Mão de obra'', ''GASTO'', TRUE),
    (NULL, ''Outras despesas'', ''GASTO'', TRUE)'
);
PREPARE migration_statement FROM @seed_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;
