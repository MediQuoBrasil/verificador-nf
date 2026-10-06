/**
 * @file Regra de negócio: avalia o texto de uma nota e produz o veredito.
 * Função pura — sem DOM, sem rede (a data de referência entra por parâmetro).
 */

import { TOMADOR_NOT_IDENTIFIED } from '../config/layout-terms.js';
import { checkCompetencia } from './competencia-check.js';
import { collectDocuments, FIELD_CHECKS } from './field-checks.js';
import { extractTomadorSection } from './tomador-section.js';

/** @typedef {import('./field-checks.js').FieldCheck} FieldCheck */
/** @typedef {import('../core/document-reader.js').DocumentText} DocumentText */

/** @typedef {'sem-erro'|'erro'|'revisar'} Verdict */

/**
 * @typedef {Object} ValidationResult
 * @property {Verdict} verdict
 * @property {string} summary         Frase curta para a lista
 *                                    (ex.: "Erro encontrado em CNPJ e CEP").
 * @property {FieldCheck[]} checks
 * @property {boolean} sectionFound
 */

/**
 * Junta rótulos em português ("A", "A e B", "A, B e C").
 * @param {string[]} labels
 * @returns {string}
 */
const joinLabels = (labels) => (labels.length <= 1
  ? labels.join('')
  : `${labels.slice(0, -1).join(', ')} e ${labels[labels.length - 1]}`);

/**
 * Valida o tomador e a competência de uma nota.
 * @param {DocumentText} documentText
 * @param {Date} [referenceDate=new Date()]  "Hoje" — usado no fallback da competência.
 * @returns {ValidationResult}
 */
const validateDocument = (documentText, referenceDate = new Date()) => {
  const isOcr = documentText.method !== 'texto';
  const competenciaCheck = checkCompetencia({ lines: documentText.lines, isOcr, referenceDate });
  const competenciaHasError = competenciaCheck.status === 'erro';
  const { section } = extractTomadorSection(documentText.lines);

  if (!section) {
    return {
      verdict: competenciaHasError ? 'erro' : 'revisar',
      summary: competenciaHasError
        ? 'Erro encontrado em Competência · seção do tomador não localizada — confira manualmente'
        : 'Seção do tomador não localizada — confira manualmente',
      checks: [competenciaCheck],
      sectionFound: false,
    };
  }

  const docs = collectDocuments(section);
  const hasAnyDocument = docs.cnpjs.length > 0 || docs.cpfs.length > 0;
  if (!hasAnyDocument && TOMADOR_NOT_IDENTIFIED.test(section.compact)) {
    return {
      verdict: 'erro',
      summary: `Erro: nota emitida sem tomador identificado${competenciaHasError ? ' e com competência incorreta' : ''}`,
      checks: [competenciaCheck],
      sectionFound: true,
    };
  }

  const ctx = { section, isOcr };
  const checks = [...FIELD_CHECKS.map((check) => check(ctx)), competenciaCheck];
  const errors = checks.filter((check) => check.status === 'erro').map((check) => check.label);
  const warnings = checks.filter((check) => check.status === 'alerta').map((check) => check.label);

  if (errors.length > 0) {
    return {
      verdict: 'erro', summary: `Erro encontrado em ${joinLabels(errors)}`, checks, sectionFound: true,
    };
  }
  if (warnings.length > 0) {
    return {
      verdict: 'revisar', summary: `Revisar ${joinLabels(warnings)}`, checks, sectionFound: true,
    };
  }
  return {
    verdict: 'sem-erro', summary: 'Sem erro', checks, sectionFound: true,
  };
};

export default validateDocument;
