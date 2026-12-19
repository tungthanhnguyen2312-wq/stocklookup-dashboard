"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const vc = require("../assets/js/valuation-coverage.js");
const dash = require("../assets/js/dashboard-product-summary.js");
const ws = require("../assets/js/investment-workspace.js");

const REPO_ROOT = path.resolve(__dirname, "..");

function stripTags(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

// Self-contained fixture reproducing the exact Producer integrated_decision_v1.valuation_methods
// records for EVF, HPG, PAN, POW, SSI, VCB (2026-11-27 sample).
const SAMPLE_SIX_TICKERS = {
  EVF: {
    ticker: "EVF",
    valuation_methods: {
      "EV/EBITDA": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "EV/EBITDA",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "EV/EBITDA_CALC_READY": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED",
        method_id: "EV/EBITDA_CALC_READY",
        period_basis: "2026-Q1",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "EV/Sales": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "EV/Sales",
        p3f_method_status: "NOT_APPLICABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "NOT_APPLICABLE",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "P/B": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "P/B",
        p3f_method_status: "NOT_APPLICABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "NOT_APPLICABLE",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "P/B_CURRENT_RESEARCH": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT",
        method_id: "P/B_CURRENT_RESEARCH",
        period_basis: "POINT_IN_TIME_BALANCE_SHEET",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "P/E": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["PARENT_PROFIT_NOT_QUALIFIED", "SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "P/E",
        p3f_method_status: "NOT_APPLICABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "NOT_APPLICABLE",
        status: "INPUT_BLOCKED",
        value: null,
      },
      "P/E_TTM": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "P/E_TTM",
        period_basis: "TTM_SUM",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "P/S": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "P/S",
        p3f_method_status: "NOT_APPLICABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "NOT_APPLICABLE",
        status: "NOT_APPLICABLE",
        value: null,
      },
      "P/S_TTM": {
        applicability: "NOT_APPLICABLE",
        blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
        method_id: "P/S_TTM",
        period_basis: "TTM_SUM",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        status: "NOT_APPLICABLE",
        value: null,
      },
      market_cap: {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "market_cap",
        p3f_method_status: "RESEARCH_USABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 8023969211100.0,
      },
    },
  },
  HPG: {
    ticker: "HPG",
    valuation_methods: {
      "EV/EBITDA": {
        applicability: "APPLICABLE",
        blocker_reason_codes: ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"],
        method_id: "EV/EBITDA",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        status: "INPUT_BLOCKED",
        value: null,
      },
      "EV/EBITDA_CALC_READY": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [
          "ebitda_not_ready",
          "unusable_term:cash_and_cash_equivalents",
          "unusable_term:total_interest_bearing_debt",
        ],
        denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED",
        method_id: "EV/EBITDA_CALC_READY",
        period_basis: "2026-Q2",
        status: "INPUT_BLOCKED",
        value: null,
      },
      "EV/Sales": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "EV/Sales",
        p3f_method_status: "VALUATION_READY",
        period_basis: "2024",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 1.7578789396442283,
      },
      "P/B": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "P/B",
        p3f_method_status: "VALUATION_READY",
        period_basis: "2024",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 1.465492536013219,
      },
      "P/B_CURRENT_RESEARCH": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT",
        limitations: [
          "CURRENT_RESEARCH_ONLY",
          "NOT_AUTHORITATIVE",
          "NOT_FOR_TARGET_PRICE",
          "NCI_NOT_DEDUCTED",
          "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY",
          "PROVIDER_EQUITY_VALUE_NOT_INDEPENDENTLY_RECONCILED",
        ],
        method_id: "P/B_CURRENT_RESEARCH",
        period_basis: "POINT_IN_TIME_BALANCE_SHEET",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        statement_scope: "consolidated",
        status: "RESEARCH_USABLE",
        value: 1.2019805390663805,
      },
      "P/B_OFFICIAL_RESEARCH": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        denominator_metric: "shareholders_equity",
        denominator_period_semantics: "BALANCE_SHEET_INSTANT",
        limitations: [
          "CURRENT_RESEARCH_ONLY",
          "NOT_AUTHORITATIVE",
          "NOT_PIT",
          "NOT_FOR_TARGET_PRICE",
          "NOT_FOR_SIZING",
          "NOT_FOR_EXECUTION",
          "NO_ANNUALIZATION_OR_TTM",
          "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY",
        ],
        method_id: "P/B_OFFICIAL_RESEARCH",
        period_basis: "2026-H1",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        statement_scope: "consolidated",
        status: "RESEARCH_USABLE",
        value: 1.1872506440312596,
      },
      "P/E": {
        applicability: "APPLICABLE",
        blocker_reason_codes: ["PARENT_PROFIT_NOT_QUALIFIED"],
        method_id: "P/E",
        p3f_method_status: "VALUATION_BLOCKED",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "BLOCKED",
        status: "INPUT_BLOCKED",
        value: null,
      },
      "P/E_REPORTED_PERIOD": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        denominator_metric: "net_income",
        denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED",
        earnings_definition: "REPORTED_TOTAL_NET_INCOME_NOT_PARENT_ATTRIBUTABLE",
        limitations: [
          "CURRENT_RESEARCH_ONLY",
          "NOT_AUTHORITATIVE",
          "NOT_PIT",
          "NOT_FOR_TARGET_PRICE",
          "NOT_FOR_SIZING",
          "NOT_FOR_EXECUTION",
          "NO_ANNUALIZATION_OR_TTM",
          "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY",
        ],
        method_id: "P/E_REPORTED_PERIOD",
        period_basis: "2026-H1",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        statement_scope: "consolidated",
        status: "RESEARCH_USABLE",
        value: 10.853406611291836,
      },
      "P/E_TOTAL_INCLUDING_NCI": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "P/E_TOTAL_INCLUDING_NCI",
        p3f_method_status: "VALUATION_READY",
        period_basis: "2024",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 13.97792543857198,
      },
      "P/E_TTM": {
        applicability: "APPLICABLE",
        blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"],
        method_id: "P/E_TTM",
        period_basis: "TTM_SUM",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        status: "INPUT_BLOCKED",
        value: null,
      },
      "P/S": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "P/S",
        p3f_method_status: "VALUATION_READY",
        period_basis: "2024",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 1.2100022200768628,
      },
      "P/S_REPORTED_PERIOD": {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        denominator_metric: "revenue",
        denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED",
        limitations: [
          "CURRENT_RESEARCH_ONLY",
          "NOT_AUTHORITATIVE",
          "NOT_PIT",
          "NOT_FOR_TARGET_PRICE",
          "NOT_FOR_SIZING",
          "NOT_FOR_EXECUTION",
          "NO_ANNUALIZATION_OR_TTM",
          "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY",
        ],
        method_id: "P/S_REPORTED_PERIOD",
        period_basis: "2026-H1",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        statement_scope: "consolidated",
        status: "RESEARCH_USABLE",
        value: 1.554834196521068,
      },
      "P/S_TTM": {
        applicability: "APPLICABLE",
        blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE"],
        method_id: "P/S_TTM",
        period_basis: "TTM_SUM",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        status: "INPUT_BLOCKED",
        value: null,
      },
      market_cap: {
        applicability: "APPLICABLE",
        blocker_reason_codes: [],
        method_id: "market_cap",
        p3f_method_status: "RESEARCH_USABLE",
        period_basis: "EXISTING_CURRENT_VALUATION_METHOD",
        share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
        source_status: "RESEARCH_USABLE",
        status: "RESEARCH_USABLE",
        value: 168014993948000.0,
      },
    },
  },
  PAN: {
    ticker: "PAN",
    valuation_methods: {
      "EV/EBITDA": { applicability: "APPLICABLE", blocker_reason_codes: ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"], method_id: "EV/EBITDA", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", status: "INPUT_BLOCKED", value: null },
      "EV/EBITDA_CALC_READY": { applicability: "APPLICABLE", blocker_reason_codes: ["ebitda_not_ready"], denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED", method_id: "EV/EBITDA_CALC_READY", period_basis: "2026-Q1", status: "INPUT_BLOCKED", value: null },
      "EV/Sales": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "EV/Sales", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 0.7733110656691838 },
      "P/B": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/B", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 0.42583127943079707 },
      "P/B_CURRENT_RESEARCH": { applicability: "APPLICABLE", blocker_reason_codes: [], equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT", limitations: ["CURRENT_RESEARCH_ONLY", "NOT_AUTHORITATIVE", "NOT_FOR_TARGET_PRICE", "NCI_NOT_DEDUCTED", "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY", "PROVIDER_EQUITY_VALUE_NOT_INDEPENDENTLY_RECONCILED"], method_id: "P/B_CURRENT_RESEARCH", period_basis: "POINT_IN_TIME_BALANCE_SHEET", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", statement_scope: "consolidated", status: "RESEARCH_USABLE", value: 0.39160267917202607 },
      "P/E": { applicability: "APPLICABLE", blocker_reason_codes: ["PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E", p3f_method_status: "VALUATION_BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/E_TOTAL_INCLUDING_NCI": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/E_TOTAL_INCLUDING_NCI", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 3.232571539461266 },
      "P/E_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E_TTM", period_basis: "TTM_SUM", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/S": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/S", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 0.23314280364581863 },
      "P/S_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE"], method_id: "P/S_TTM", period_basis: "TTM_SUM", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", status: "INPUT_BLOCKED", value: null },
      market_cap: { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "market_cap", p3f_method_status: "RESEARCH_USABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 3772631148300.0 },
    },
  },
  POW: {
    ticker: "POW",
    valuation_methods: {
      "EV/EBITDA": { applicability: "APPLICABLE", blocker_reason_codes: ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"], method_id: "EV/EBITDA", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", status: "INPUT_BLOCKED", value: null },
      "EV/EBITDA_CALC_READY": { applicability: "APPLICABLE", blocker_reason_codes: ["ebitda_not_ready"], denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED", method_id: "EV/EBITDA_CALC_READY", period_basis: "2026-Q1", status: "INPUT_BLOCKED", value: null },
      "EV/Sales": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "EV/Sales", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 1.7023441032350934 },
      "P/B": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/B", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 1.1676707530272354 },
      "P/B_CURRENT_RESEARCH": { applicability: "APPLICABLE", blocker_reason_codes: [], equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT", limitations: ["CURRENT_RESEARCH_ONLY", "NOT_AUTHORITATIVE", "NOT_FOR_TARGET_PRICE", "NCI_NOT_DEDUCTED", "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY", "PROVIDER_EQUITY_VALUE_NOT_INDEPENDENTLY_RECONCILED"], method_id: "P/B_CURRENT_RESEARCH", period_basis: "POINT_IN_TIME_BALANCE_SHEET", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", statement_scope: "consolidated", status: "RESEARCH_USABLE", value: 0.9806316270875948 },
      "P/E": { applicability: "APPLICABLE", blocker_reason_codes: ["PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E", p3f_method_status: "VALUATION_BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/E_TOTAL_INCLUDING_NCI": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/E_TOTAL_INCLUDING_NCI", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 33.430331467426605 },
      "P/E_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E_TTM", period_basis: "TTM_SUM", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/S": { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "P/S", p3f_method_status: "VALUATION_READY", period_basis: "2024", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 1.3362387575399608 },
      "P/S_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE"], method_id: "P/S_TTM", period_basis: "TTM_SUM", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", status: "INPUT_BLOCKED", value: null },
      market_cap: { applicability: "APPLICABLE", blocker_reason_codes: [], method_id: "market_cap", p3f_method_status: "RESEARCH_USABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "CURRENT_SHARE_RESEARCH_PROXY", source_status: "RESEARCH_USABLE", status: "RESEARCH_USABLE", value: 40495563081600.0 },
    },
  },
  SSI: {
    ticker: "SSI",
    valuation_methods: {
      "EV/EBITDA": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "EV/EBITDA", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", status: "NOT_APPLICABLE", value: null },
      "EV/EBITDA_CALC_READY": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED", method_id: "EV/EBITDA_CALC_READY", period_basis: "2026-Q1", status: "NOT_APPLICABLE", value: null },
      "EV/Sales": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "EV/Sales", p3f_method_status: "NOT_APPLICABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "NOT_APPLICABLE", status: "NOT_APPLICABLE", value: null },
      "P/B": { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "P/B", p3f_method_status: "VALUATION_BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/B_CURRENT_RESEARCH": { applicability: "APPLICABLE", blocker_reason_codes: ["MARKET_CAP_RESEARCH_INPUT_UNAVAILABLE"], equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT", method_id: "P/B_CURRENT_RESEARCH", period_basis: "POINT_IN_TIME_BALANCE_SHEET", share_basis: "PROVIDER_VALUATION_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/E": { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "P/E", p3f_method_status: "VALUATION_BLOCKED", period_basis: "2024", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/E_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E_TTM", period_basis: "TTM_SUM", share_basis: "PROVIDER_VALUATION_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/S": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "P/S", p3f_method_status: "NOT_APPLICABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "NOT_APPLICABLE", status: "NOT_APPLICABLE", value: null },
      "P/S_TTM": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "P/S_TTM", period_basis: "TTM_SUM", share_basis: "PROVIDER_VALUATION_PROXY", status: "NOT_APPLICABLE", value: null },
      market_cap: { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "market_cap", p3f_method_status: "BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
    },
  },
  VCB: {
    ticker: "VCB",
    valuation_methods: {
      "EV/EBITDA": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "EV/EBITDA", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", status: "NOT_APPLICABLE", value: null },
      "EV/EBITDA_CALC_READY": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], denominator_period_semantics: "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED", method_id: "EV/EBITDA_CALC_READY", period_basis: "2026-Q1", status: "NOT_APPLICABLE", value: null },
      "EV/Sales": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "EV/Sales", p3f_method_status: "NOT_APPLICABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "NOT_APPLICABLE", status: "NOT_APPLICABLE", value: null },
      "P/B": { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "P/B", p3f_method_status: "VALUATION_BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/B_CURRENT_RESEARCH": { applicability: "APPLICABLE", blocker_reason_codes: ["MARKET_CAP_RESEARCH_INPUT_UNAVAILABLE"], equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT", method_id: "P/B_CURRENT_RESEARCH", period_basis: "POINT_IN_TIME_BALANCE_SHEET", share_basis: "PROVIDER_VALUATION_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/E": { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "FINANCIAL_VALUE_SCALE_NOT_CANONICAL_FOR_CURRENT_VALUATION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "P/E", p3f_method_status: "VALUATION_BLOCKED", period_basis: "2024", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
      "P/E_TTM": { applicability: "APPLICABLE", blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], method_id: "P/E_TTM", period_basis: "TTM_SUM", share_basis: "PROVIDER_VALUATION_PROXY", status: "INPUT_BLOCKED", value: null },
      "P/S": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "P/S", p3f_method_status: "NOT_APPLICABLE", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "NOT_APPLICABLE", status: "NOT_APPLICABLE", value: null },
      "P/S_TTM": { applicability: "NOT_APPLICABLE", blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], method_id: "P/S_TTM", period_basis: "TTM_SUM", share_basis: "PROVIDER_VALUATION_PROXY", status: "NOT_APPLICABLE", value: null },
      market_cap: { applicability: "APPLICABLE", blocker_reason_codes: ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], method_id: "market_cap", p3f_method_status: "BLOCKED", period_basis: "EXISTING_CURRENT_VALUATION_METHOD", share_basis: "PROVIDER_VALUATION_PROXY", source_status: "BLOCKED", status: "INPUT_BLOCKED", value: null },
    },
  },
};

test("renders Producer valuation_methods for HPG, SSI, PAN, POW, EVF, VCB with zero raw codes and full provenance", () => {
  for (const [ticker, payload] of Object.entries(SAMPLE_SIX_TICKERS)) {
    const html = vc.renderTickerValuationMethodsHtml(ticker, payload, { session: "2026-11-27" });
    const visible = stripTags(html);

    assert.match(visible, new RegExp(ticker));
    assert.match(visible, /2026-11-27/);
    assert.match(visible, /Phiên dữ liệu:/);
    assert.match(visible, /Kỳ báo cáo:/);
    assert.match(visible, /Phương pháp:/);
    assert.match(visible, /Nguồn:/);
    assert.match(visible, /Mức sử dụng:/);

    // No raw SCREAMING_SNAKE codes or snake_case blocker tokens leak in visible text
    assert.doesNotMatch(
      visible,
      /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/,
      `raw SCREAMING_SNAKE code leaked for ${ticker}: ${visible}`
    );
    assert.doesNotMatch(
      visible,
      /\b(ebitda_not_ready|unusable_term:|missing_explicit_official_ex_date_on_share_relevant_event)\b/,
      `raw lowercase blocker leaked for ${ticker}`
    );
  }

  // EVF P/E has applicability=NOT_APPLICABLE even though status=INPUT_BLOCKED -> must classify NOT_APPLICABLE
  const evfHtml = vc.renderTickerValuationMethodsHtml("EVF", SAMPLE_SIX_TICKERS.EVF, { session: "2026-11-27" });
  const evfPeRow = evfHtml.match(/<tr[^>]*data-vc-method="P\/E"[^>]*>[\s\S]*?<\/tr>/);
  assert.ok(evfPeRow);
  assert.match(evfPeRow[0], /data-vc-authority="NOT_APPLICABLE"/);
  assert.match(stripTags(evfPeRow[0]), /Không áp dụng/);
  assert.doesNotMatch(stripTags(evfPeRow[0]), /\b0(?:[.,]0+)?×/);

  // HPG research-tier values must carry the visible research badge
  const hpgHtml = vc.renderTickerValuationMethodsHtml("HPG", SAMPLE_SIX_TICKERS.HPG, { session: "2026-11-27" });
  const hpgPbRow = hpgHtml.match(/<tr[^>]*data-vc-method="P\/B_OFFICIAL_RESEARCH"[^>]*>[\s\S]*?<\/tr>/);
  assert.ok(hpgPbRow);
  assert.match(hpgPbRow[0], /data-vc-authority="RESEARCH"/);
  assert.match(hpgPbRow[0], /data-research-badge="true"/);
  assert.match(stripTags(hpgPbRow[0]), /Nghiên cứu — không phải số liệu chính thức/);
  assert.match(stripTags(hpgPbRow[0]), /Bán niên đầu 2026/);

  // SSI blocked market_cap must show "Chưa có dữ liệu", never 0
  const ssiHtml = vc.renderTickerValuationMethodsHtml("SSI", SAMPLE_SIX_TICKERS.SSI, { session: "2026-11-27" });
  const ssiMcapRow = ssiHtml.match(/<tr[^>]*data-vc-method="market_cap"[^>]*>[\s\S]*?<\/tr>/);
  assert.ok(ssiMcapRow);
  assert.match(ssiMcapRow[0], /data-vc-authority="MISSING"/);
  assert.match(stripTags(ssiMcapRow[0]), /Chưa có dữ liệu/);
  assert.doesNotMatch(stripTags(ssiMcapRow[0]), /\b0(?:\s*tỷ|\s*đồng)/);
});

test("clearly distinguishes OFFICIAL, RESEARCH, PROXY, MISSING, NOT_APPLICABLE and enforces research badge and no-zero rule", () => {
  const methods = {
    BVPS: {
      method_id: "BVPS",
      value: 24500,
      status: "OFFICIAL_QUALIFIED",
      tier: "OFFICIAL",
      share_basis: "OFFICIAL_SHARE_COUNT",
      period_basis: "2026-H1",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    "P/E_TTM": {
      method_id: "P/E_TTM",
      value: 11.4,
      status: "OFFLINE_RESEARCH_ONLY",
      transcription_basis: "DUAL_READER_REVIEWED_TRANSCRIPTION",
      period_basis: "2026-Q3",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    "P/B": {
      method_id: "P/B",
      value: 1.55,
      status: "READY_RESEARCH_PROXY",
      share_basis: "CURRENT_SHARE_RESEARCH_PROXY",
      period_basis: "2026-Q3",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    "EV/EBITDA": {
      method_id: "EV/EBITDA",
      value: 0, // blocked metric must NEVER render 0 even if upstream emits 0
      status: "INPUT_BLOCKED",
      applicability: "APPLICABLE",
      period_basis: "2026-Q3",
      blocker_reason_codes: ["MISSING_DEBT_OR_CASH_INPUTS"],
    },
    "P/S": {
      method_id: "P/S",
      value: null,
      status: "NOT_APPLICABLE",
      applicability: "NOT_APPLICABLE",
      blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
    },
  };

  // Test both LOCAL (full numeric values) and PUBLIC / missing flag (status-only + note)
  const htmlLocal = vc.renderTickerValuationMethodsHtml("TEST", methods, { session: "2026-11-27", publicationSurface: "LOCAL" });
  const visibleLocal = stripTags(htmlLocal);
  assert.match(htmlLocal, /data-vc-surface="LOCAL"/);

  const bvpsRow = htmlLocal.match(/<tr[^>]*data-vc-method="BVPS"[^>]*>[\s\S]*?<\/tr>/)[0];
  assert.match(bvpsRow, /data-vc-authority="OFFICIAL"/);
  assert.match(stripTags(bvpsRow), /Chính thức/);
  assert.match(stripTags(bvpsRow), /24\.500 đồng\/cp/);
  assert.doesNotMatch(bvpsRow, /data-research-badge="true"/);

  const peTtmRow = htmlLocal.match(/<tr[^>]*data-vc-method="P\/E_TTM"[^>]*>[\s\S]*?<\/tr>/)[0];
  assert.match(peTtmRow, /data-vc-authority="RESEARCH"/);
  assert.match(peTtmRow, /data-research-badge="true"/);
  assert.match(stripTags(peTtmRow), /Nghiên cứu — không phải số liệu chính thức/);
  assert.match(stripTags(peTtmRow), /11,40×/);

  const pbRow = htmlLocal.match(/<tr[^>]*data-vc-method="P\/B"[^>]*>[\s\S]*?<\/tr>/)[0];
  assert.match(pbRow, /data-vc-authority="PROXY"/);
  assert.match(stripTags(pbRow), /Ước tính tham khảo \(Proxy\)/);
  assert.match(pbRow, /data-research-badge="true"/);

  const evEbitdaRow = htmlLocal.match(/<tr[^>]*data-vc-method="EV\/EBITDA"[^>]*>[\s\S]*?<\/tr>/)[0];
  assert.match(evEbitdaRow, /data-vc-authority="MISSING"/);
  assert.match(evEbitdaRow, /data-vc-usable="false"/);
  assert.match(stripTags(evEbitdaRow), /Chưa có dữ liệu/);
  assert.doesNotMatch(stripTags(evEbitdaRow), /0,00×/);

  const psRow = htmlLocal.match(/<tr[^>]*data-vc-method="P\/S"[^>]*>[\s\S]*?<\/tr>/)[0];
  assert.match(psRow, /data-vc-authority="NOT_APPLICABLE"/);
  assert.match(stripTags(psRow), /Không áp dụng/);

  assert.doesNotMatch(visibleLocal, /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/);

  // PUBLIC / missing flag: hides all numeric values, shows status-only + note, keeps OFFICIAL/RESEARCH/PROXY/MISSING/NOT_APPLICABLE distinction
  const htmlPublicDefault = vc.renderTickerValuationMethodsHtml("TEST", methods, { session: "2026-11-27" });
  const visiblePublic = stripTags(htmlPublicDefault);
  assert.match(htmlPublicDefault, /data-vc-surface="PUBLIC"/);
  assert.match(visiblePublic, new RegExp(vc.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(visiblePublic, /24\.500|11,40×|1,55×/);
  assert.match(htmlPublicDefault, /data-vc-authority="OFFICIAL"/);
  assert.match(htmlPublicDefault, /data-vc-authority="RESEARCH"/);
  assert.match(htmlPublicDefault, /data-vc-authority="PROXY"/);
  assert.match(htmlPublicDefault, /data-vc-authority="MISSING"/);
  assert.match(htmlPublicDefault, /data-vc-authority="NOT_APPLICABLE"/);
  assert.match(htmlPublicDefault, /data-vc-value-state="status-only"/);
  assert.doesNotMatch(visiblePublic, /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/);
});

test("unknown Producer codes use explicit Vietnamese fallback label and never leak raw codes", () => {
  const methods = {
    FUTURE_UNKNOWN_RATIO: {
      method_id: "FUTURE_UNKNOWN_RATIO",
      value: null,
      status: "SOME_UNMAPPED_STATUS_CODE",
      applicability: "APPLICABLE",
      period_basis: "UNSEEN_PERIOD_SCHEME_V9",
      blocker_reason_codes: ["BRAND_NEW_BLOCKER_CODE_999"],
    },
  };

  const html = vc.renderTickerValuationMethodsHtml("XYZ", methods, { session: "2026-11-27" });
  const visible = stripTags(html);

  assert.match(visible, /chưa có nhãn tiếng Việt/);
  assert.doesNotMatch(visible, /FUTURE_UNKNOWN_RATIO/);
  assert.doesNotMatch(visible, /SOME_UNMAPPED_STATUS_CODE/);
  assert.doesNotMatch(visible, /UNSEEN_PERIOD_SCHEME_V9/);
  assert.doesNotMatch(visible, /BRAND_NEW_BLOCKER_CODE_999/);
});

test("future fields (EPS, BVPS, EV/EBITDA, earnings_yield, PROVIDER_RESEARCH) render automatically when present and show Chưa có dữ liệu when absent", () => {
  const presentFuture = {
    EPS: {
      method_id: "EPS",
      value: 3150,
      status: "AVAILABLE",
      tier: "PROVIDER_RESEARCH",
      period_basis: "TTM_SUM",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    BVPS: {
      method_id: "BVPS",
      value: 19800,
      status: "AVAILABLE",
      tier: "PROVIDER_RESEARCH",
      period_basis: "2026-Q3",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    "EV/EBITDA": {
      method_id: "EV/EBITDA",
      value: 7.25,
      status: "RESEARCH_USABLE",
      tier: "PROVIDER_RESEARCH",
      period_basis: "TTM_SUM",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
    earnings_yield: {
      method_id: "earnings_yield",
      value: 0.0875,
      status: "AVAILABLE",
      tier: "PROVIDER_RESEARCH",
      period_basis: "TTM_SUM",
      applicability: "APPLICABLE",
      blocker_reason_codes: [],
    },
  };

  // LOCAL renders full future numeric fields with research badges
  const htmlPresentLocal = vc.renderTickerValuationMethodsHtml("FUT", presentFuture, { session: "2026-11-27", publicationSurface: "LOCAL" });
  const visiblePresentLocal = stripTags(htmlPresentLocal);
  assert.match(visiblePresentLocal, /3\.150 đồng\/cp/);
  assert.match(visiblePresentLocal, /19\.800 đồng\/cp/);
  assert.match(visiblePresentLocal, /7,25×/);
  assert.match(visiblePresentLocal, /8,75%/);
  assert.match(visiblePresentLocal, /Nghiên cứu — không phải số liệu chính thức/);
  assert.match(visiblePresentLocal, /Nghiên cứu từ nhà cung cấp dữ liệu/);
  assert.doesNotMatch(visiblePresentLocal, /PROVIDER_RESEARCH/);

  // PUBLIC (default / missing flag) hides numeric values and shows status-only + note
  const htmlPresentPublic = vc.renderTickerValuationMethodsHtml("FUT", presentFuture, { session: "2026-11-27" });
  const visiblePresentPublic = stripTags(htmlPresentPublic);
  assert.doesNotMatch(visiblePresentPublic, /3\.150|19\.800|7,25×|8,75%/);
  assert.match(visiblePresentPublic, new RegExp(vc.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(visiblePresentPublic, /Nghiên cứu — không phải số liệu chính thức/);

  // Pre-redacted public JSON records (value: null, value_redacted_for_public: true) still classify as RESEARCH (not MISSING)
  const redactedFuture = {
    EPS: { method_id: "EPS", value: null, value_redacted_for_public: true, status: "AVAILABLE", tier: "PROVIDER_RESEARCH", period_basis: "TTM_SUM", applicability: "APPLICABLE", blocker_reason_codes: [] },
  };
  const redactedCls = vc.classifyMethodRecord("EPS", redactedFuture.EPS);
  assert.equal(redactedCls.authorityClass, "RESEARCH");
  assert.equal(redactedCls.hasUsableValue, true);
  assert.equal(redactedCls.isRedactedPublicValue, true);
  const htmlRedacted = vc.renderTickerValuationMethodsHtml("FUT", redactedFuture, { session: "2026-11-27" });
  assert.match(htmlRedacted, /data-vc-authority="RESEARCH"/);
  assert.match(htmlRedacted, /data-vc-value-state="status-only"/);

  const absentFuture = {
    EPS: {
      method_id: "EPS",
      value: null,
      status: "INPUT_BLOCKED",
      applicability: "APPLICABLE",
      blocker_reason_codes: ["EPS_INPUT_UNAVAILABLE"],
    },
  };
  const htmlAbsent = vc.renderTickerValuationMethodsHtml("FUT", absentFuture, {
    session: "2026-11-27",
    expectedFutureFields: ["EPS", "BVPS", "EV/EBITDA", "earnings_yield"],
  });
  for (const field of ["EPS", "BVPS", "EV/EBITDA", "earnings_yield"]) {
    const row = htmlAbsent.match(new RegExp(`<tr[^>]*data-vc-method="${field.replace("/", "\\/")}"[^>]*>[\\s\\S]*?<\\/tr>`));
    assert.ok(row, `expected future field row for ${field}`);
    assert.match(stripTags(row[0]), /Chưa có dữ liệu/);
    assert.doesNotMatch(stripTags(row[0]), /\b0(?:[.,]0+)?(?:×|%| đồng)/);
  }
  assert.match(stripTags(htmlAbsent), /Thiếu đầu vào EPS đủ điều kiện/);
});

test("computeValuationCoverage counts Producer statuses accurately and never invents counts when unavailable", () => {
  const cov = vc.computeValuationCoverage(SAMPLE_SIX_TICKERS, {
    session: "2026-11-27",
    denominator: 6,
    denominatorSource: "sample_valuation_methods_20261127",
  });

  assert.equal(cov.status, "AVAILABLE");
  assert.equal(cov.as_of_session, "2026-11-27");
  assert.equal(cov.denominator, 6);

  const byId = Object.fromEntries(cov.metrics.map((m) => [m.method_id, m]));
  assert.equal(byId.market_cap.official, 0);
  assert.equal(byId.market_cap.research, 4);
  assert.equal(byId.market_cap.usable, 4);
  assert.equal(byId.market_cap.blocked, 2);
  assert.equal(byId.market_cap.not_applicable, 0);

  assert.equal(byId["EV/EBITDA"].usable, 0);
  assert.equal(byId["EV/EBITDA"].blocked, 3);
  assert.equal(byId["EV/EBITDA"].not_applicable, 3);
  assert.equal(byId["EV/EBITDA"].top_blockers[0].code, "EXACT_EBITDA_COMPARABILITY_NOT_RETAINED");
  assert.equal(byId["EV/EBITDA"].top_blockers[0].count, 3);

  assert.equal(byId["P/E"].usable, 0);
  assert.equal(byId["P/E"].blocked, 5);
  assert.equal(byId["P/E"].not_applicable, 1);

  assert.equal(byId["P/B_OFFICIAL_RESEARCH"].research, 1);
  assert.equal(byId["P/B_OFFICIAL_RESEARCH"].missing, 5);

  for (const row of cov.metrics) {
    assert.equal(
      row.official + row.research + row.proxy + row.blocked + row.missing + row.not_applicable,
      cov.denominator,
      `partition mismatch for ${row.method_id}`
    );
  }

  // Render market-wide coverage and verify session date, denominator, Vietnamese blockers, zero raw codes
  const html = vc.renderMarketCoverageHtml(cov, "2026-11-27");
  const visible = stripTags(html);
  assert.match(visible, /2026-11-27/);
  assert.match(visible, /6 mã/);
  assert.match(visible, /4\/6/);
  assert.match(visible, /Chưa giữ lại đủ dữ liệu EBITDA tương đương/);
  assert.doesNotMatch(visible, /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/);

  // Session mismatch fails closed
  const mismatchHtml = vc.renderMarketCoverageHtml(cov, "2026-11-28");
  assert.match(mismatchHtml, /data-vc-status="session-mismatch"/);
  assert.match(stripTags(mismatchHtml), /không khớp với phiên hiện hành/);

  // Empty / missing denominator stays UNAVAILABLE and never shows 0/0
  const unavail = vc.computeValuationCoverage({}, { session: "2026-11-27", denominator: null });
  assert.equal(unavail.status, "UNAVAILABLE");
  assert.equal(unavail.denominator, null);
  assert.deepEqual(unavail.metrics, []);
  const unavailHtml = vc.renderMarketCoverageHtml(unavail, "2026-11-27");
  assert.match(stripTags(unavailHtml), /Chưa có dữ liệu/);
  assert.doesNotMatch(stripTags(unavailHtml), /0\/0/);
});

test("marketCloseHtml renders universe_turnover_proxy separately with NON_AUTHORITATIVE_RESEARCH_PROXY label and leaves official liquidity untouched", () => {
  const baseSummary = {
    as_of_session: "2026-11-27",
    market_close: {
      contract_version: "market_close_intelligence/v1",
      session: "2026-11-27",
      benchmark_index: { status: "AVAILABLE", close: 1265.4, change_points: 6.2, change_percent: 0.49, authority: "PROVIDER_UNQUALIFIED" },
      breadth: { status: "AVAILABLE", denominator: 956, advancing: 490, declining: 310, unchanged: 156 },
      sectors: { status: "AVAILABLE", groups_with_more_decliners_than_advancers: 4, weakening: [] },
      liquidity_status: "UNAVAILABLE",
      foreign_flow_status: "UNAVAILABLE",
      macro_usable_axes: [],
    },
  };

  // Absent universe_turnover_proxy -> renders nothing extra
  const withoutProxy = dash.marketCloseHtml(baseSummary);
  assert.doesNotMatch(withoutProxy, /mc-turnover-proxy/);
  assert.match(withoutProxy, /Thanh khoản toàn sàn: chưa có/);

  // Present via components.universe_turnover_proxy (low liquidity bounce)
  const withBounceProxy = Object.assign({}, baseSummary, {
    market_close: Object.assign({}, baseSummary.market_close, {
      components: {
        universe_turnover_proxy: {
          status: "AVAILABLE",
          method: "AGGREGATED_UNIVERSE_TURNOVER_PROXY",
          authority: "NON_AUTHORITATIVE_RESEARCH_PROXY",
          is_official_liquidity: false,
          ratio: 0.78,
          covered_ticker_count: 812,
          eligible_universe_count: 956,
          coverage_ratio: 0.849372,
          scope: "ELIGIBLE_SAME_SESSION_DESCRIPTIVE_UNIVERSE",
          reason_codes: [],
        },
      },
      interpretation: {
        turnover_proxy_label: "BOUNCE_LOW_LIQUIDITY_UNCONFIRMED",
      },
    }),
  });

  // PUBLIC (missing flag) hides turnover ratio & VN-Index number, keeps official liquidity, coverage counts, and status note
  const htmlBouncePublic = dash.marketCloseHtml(withBounceProxy);
  const visibleBouncePublic = stripTags(htmlBouncePublic);
  assert.match(htmlBouncePublic, /<p class="cockpit-note">Thanh khoản toàn sàn: chưa có · Giao dịch khối ngoại toàn sàn: chưa có\.<\/p><div class="mc-turnover-proxy"/);
  assert.match(visibleBouncePublic, /Proxy nghiên cứu — không phải thanh khoản chính thức/);
  assert.match(visibleBouncePublic, /Nhịp hồi với thanh khoản thấp, chưa được xác nhận/);
  assert.doesNotMatch(visibleBouncePublic, /0,78×/);
  assert.doesNotMatch(visibleBouncePublic, /1\.265,4/);
  assert.match(visibleBouncePublic, /812\/956/);
  assert.match(visibleBouncePublic, new RegExp(vc.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  // Raw codes never appear in the turnover proxy visible block
  const proxyBlockMatch = htmlBouncePublic.match(/<div class="mc-turnover-proxy"[\s\S]*?<\/div><details/);
  assert.ok(proxyBlockMatch);
  assert.doesNotMatch(stripTags(proxyBlockMatch[0]), /NON_AUTHORITATIVE_RESEARCH_PROXY|BOUNCE_LOW_LIQUIDITY_UNCONFIRMED|AGGREGATED_UNIVERSE_TURNOVER_PROXY/);

  // LOCAL shows full ratio and VN-Index number
  const htmlBounceLocal = dash.marketCloseHtml(withBounceProxy, { publicationSurface: "LOCAL" });
  const visibleBounceLocal = stripTags(htmlBounceLocal);
  assert.match(visibleBounceLocal, /0,78×/);
  assert.match(visibleBounceLocal, /1\.265,4/);
  assert.match(visibleBounceLocal, /812\/956/);

  // Above-average advance descriptive label
  const withAdvanceProxy = Object.assign({}, baseSummary, {
    market_close: Object.assign({}, baseSummary.market_close, {
      universe_turnover_proxy: {
        status: "AVAILABLE",
        authority: "NON_AUTHORITATIVE_RESEARCH_PROXY",
        is_official_liquidity: false,
        ratio: 1.32,
        covered_ticker_count: 900,
        eligible_universe_count: 956,
        coverage_ratio: 0.941423,
      },
      turnover_proxy_label: "ADVANCE_ON_ABOVE_AVERAGE_TURNOVER",
    }),
  });
  assert.match(stripTags(dash.marketCloseHtml(withAdvanceProxy)), /Đà tăng đi kèm thanh khoản cao hơn mức trung bình 20 phiên/);

  // Unavailable turnover proxy -> shows Chưa có dữ liệu, never 0
  const unavailProxy = vc.renderTurnoverProxyHtml({
    session: "2026-11-27",
    components: {
      universe_turnover_proxy: {
        status: "UNAVAILABLE",
        authority: "NON_AUTHORITATIVE_RESEARCH_PROXY",
        is_official_liquidity: false,
        ratio: null,
        reason_codes: ["TURNOVER_PROXY_COVERAGE_BELOW_MINIMUM"],
      },
    },
  });
  assert.match(stripTags(unavailProxy), /Proxy nghiên cứu — không phải thanh khoản chính thức/);
  assert.match(stripTags(unavailProxy), /Chưa có dữ liệu/);
  assert.match(stripTags(unavailProxy), /Độ phủ mã có dữ liệu khối lượng thấp hơn ngưỡng tối thiểu/);
  assert.doesNotMatch(stripTags(unavailProxy), /0,00×/);
});

test("dashboard.html, investment-workspace.html and decisionCardHtml wire the Valuation & Coverage surfaces cleanly", () => {
  const buildInfo = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "data", "build_info.json"), "utf8"));
  const dashHtml = fs.readFileSync(path.join(REPO_ROOT, "dashboard.html"), "utf8");
  const wsHtml = fs.readFileSync(path.join(REPO_ROOT, "investment-workspace.html"), "utf8");

  assert.match(dashHtml, /id="vc-market-coverage"/);
  assert.match(dashHtml, new RegExp(`assets/js/valuation-coverage\\.js\\?v=${buildInfo.build_id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.match(wsHtml, /id="ws-valuation-coverage"/);
  assert.match(wsHtml, /id="ws-ticker-valuation-coverage"/);
  assert.match(wsHtml, new RegExp(`assets/js/valuation-coverage\\.js\\?v=${buildInfo.build_id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));

  // decisionCardHtml embeds the panel cleanly when valuation methods are present, with no nested <details>
  const card = {
    ticker: "HPG",
    sector: "STEEL",
    as_of_session: "2026-11-27",
    research_stance: "WAIT_FOR_CONFIRMATION",
    research_action_posture: "WATCH_ONLY",
    evidence_currency: "CURRENT_SESSION",
    valuation: {
      relative_research_state: "RELATIVE_RESEARCH_UNAVAILABLE",
      method_diagnostics: SAMPLE_SIX_TICKERS.HPG.valuation_methods,
    },
    fundamental: {},
    tactical: {},
    catalyst: {},
    liquidity: {},
    confirmation: {},
    invalidation: { technical: {}, fundamental: {} },
    counter_thesis: {},
    why: {},
    portfolio: { evaluated: false },
    prospective_case: {},
    lineage: {},
  };
  const cardHtml = ws.decisionCardHtml(card, { ticker: "HPG" });
  assert.match(cardHtml, /data-vc-panel="ticker"/);
  assert.match(cardHtml, /Nghiên cứu — không phải số liệu chính thức/);
  assert.doesNotMatch(stripTags(cardHtml), /giá mục tiêu/i);
});

test("publication surface resolution fails safe to PUBLIC when BUILD_INFO flag is missing, and respects LOCAL when set", () => {
  const sc = require("../assets/js/session-coherence.js");
  const prevBuildInfo = globalThis.BUILD_INFO;
  try {
    delete globalThis.BUILD_INFO;
    assert.equal(sc.resolvePublicationSurface(), "PUBLIC");
    assert.equal(sc.resolvePublicationSurface({}), "PUBLIC");
    assert.equal(sc.resolvePublicationSurface({ publication_surface: "UNKNOWN" }), "PUBLIC");
    assert.equal(sc.resolvePublicationSurface({ publication_surface: "PUBLIC" }), "PUBLIC");
    assert.equal(sc.resolvePublicationSurface({ publication_surface: "LOCAL" }), "LOCAL");

    // Global BUILD_INFO = LOCAL switches rendering to LOCAL without explicit per-call option
    globalThis.BUILD_INFO = { publication_surface: "LOCAL" };
    assert.equal(sc.resolvePublicationSurface(), "LOCAL");
    const localViaGlobal = vc.renderTickerValuationMethodsHtml("HPG", SAMPLE_SIX_TICKERS.HPG, { session: "2026-11-27" });
    assert.match(localViaGlobal, /data-vc-surface="LOCAL"/);
    assert.match(stripTags(localViaGlobal), /1,20×/);

    // Explicit PUBLIC overrides global LOCAL
    const explicitPublic = vc.renderTickerValuationMethodsHtml("HPG", SAMPLE_SIX_TICKERS.HPG, { session: "2026-11-27", publicationSurface: "PUBLIC" });
    assert.match(explicitPublic, /data-vc-surface="PUBLIC"/);
    assert.doesNotMatch(stripTags(explicitPublic), /1,20×/);
    assert.match(stripTags(explicitPublic), new RegExp(vc.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

    // Missing publication_surface in BUILD_INFO fails safe to PUBLIC
    globalThis.BUILD_INFO = { build_id: "test-no-surface" };
    assert.equal(sc.resolvePublicationSurface(), "PUBLIC");
    const missingFlagHtml = vc.renderTickerValuationMethodsHtml("HPG", SAMPLE_SIX_TICKERS.HPG, { session: "2026-11-27" });
    assert.match(missingFlagHtml, /data-vc-surface="PUBLIC"/);
    assert.doesNotMatch(stripTags(missingFlagHtml), /1,20×/);
  } finally {
    if (prevBuildInfo === undefined) delete globalThis.BUILD_INFO;
    else globalThis.BUILD_INFO = prevBuildInfo;
  }
});

test("schema-incompatible workspace summary renders an explicit Vietnamese build warning, never a silent zero", () => {
  // Shape written by tools/build_valuation_coverage.py when a populated workspace read model
  // cannot be consumed (for example, detail shards under an unexpected key).
  const summary = {
    contract_version: "dashboard_valuation_coverage_summary/v1",
    publication_surface: "LOCAL",
    status: "UNAVAILABLE",
    as_of_session: "2026-12-17",
    denominator: null,
    observed_ticker_count: 0,
    metrics: [],
    reason_codes: [
      "WORKSPACE_DETAIL_SCHEMA_INCOMPATIBLE",
      "WORKSPACE_DETAIL_SHARD_TICKERS_MISSING:H.json",
    ],
  };
  const html = vc.renderMarketCoverageHtml(summary, "2026-12-17");
  const visible = stripTags(html);
  assert.match(html, /data-vc-status="unavailable"/);
  assert.match(visible, /lệch cấu trúc với nguồn phát hành/);
  assert.doesNotMatch(visible, /0\/0|\b0 mã\b/);
  assert.doesNotMatch(visible, /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/);

  const legitimate = { ...summary, reason_codes: ["NO_VALUATION_METHOD_RECORDS"] };
  const legitimateVisible = stripTags(vc.renderMarketCoverageHtml(legitimate, "2026-12-17"));
  assert.match(legitimateVisible, /chưa có bản ghi phương pháp định giá/);
  assert.doesNotMatch(legitimateVisible, /lệch cấu trúc/);
});

test("separates research-eligible without value from numeric values on LOCAL and PUBLIC without implying a number", () => {
  const records = {
    AAA: {
      ticker: "AAA",
      valuation: {
        method_diagnostics: {
          market_cap: { status: "RESEARCH_USABLE", value: 1200000000000 },
        },
      },
    },
    BBB: {
      ticker: "BBB",
      valuation: {
        method_diagnostics: {
          market_cap: {
            status: "RESEARCH_USABLE",
            distribution_status: "STATUS_ONLY",
            distribution_surface: "LOCAL",
            availability_state: "AVAILABLE_QUALIFIED",
            value: null,
          },
        },
      },
    },
    CCC: {
      ticker: "CCC",
      valuation: {
        method_diagnostics: {
          market_cap: {
            status: "RESEARCH_USABLE",
            distribution_status: "STATUS_ONLY",
            value_hidden_reason: "DATA_RIGHTS_RESTRICTED",
            value: null,
          },
        },
      },
    },
    DDD: {
      ticker: "DDD",
      valuation: {
        method_diagnostics: {
          market_cap: { status: null, value: null },
        },
      },
    },
  };

  const summary = vc.computeValuationCoverage(records, { session: "2026-12-17", denominator: 4 });
  assert.equal(summary.status, "AVAILABLE");
  const m = summary.metrics[0];
  assert.equal(m.usable, 1);
  assert.equal(m.research_eligible_no_value, 2);
  assert.equal(m.missing, 1);
  assert.equal(m.official + m.research + m.proxy + m.research_eligible_no_value + m.blocked + m.missing + m.not_applicable, 4);
  assert.equal(m.usable_ratio, 0.25);

  const tableHtml = vc.renderMarketCoverageHtml(summary, "2026-12-17", { publicationSurface: "PUBLIC" });
  const tableText = stripTags(tableHtml);
  assert.match(tableText, /Có giá trị/);
  assert.match(tableText, /Đủ điều kiện nghiên cứu \(chưa có số\)/);
  assert.match(tableText, /Thiếu dữ liệu/);
  assert.doesNotMatch(tableText, /1\.200/);

  // On LOCAL, STATUS_ONLY + value:null shows "Đủ điều kiện nghiên cứu (chưa có số)", never guesses "Ẩn theo quyền dữ liệu".
  const bbbLocalHtml = vc.renderTickerValuationMethodsHtml("BBB", records.BBB, { session: "2026-12-17", publicationSurface: "LOCAL" });
  assert.match(bbbLocalHtml, /data-vc-usable="false"/);
  assert.match(bbbLocalHtml, /data-vc-value-state="research-eligible-no-value"/);
  assert.match(stripTags(bbbLocalHtml), /Đủ điều kiện nghiên cứu \(chưa có số\)/);
  assert.doesNotMatch(stripTags(bbbLocalHtml), /Ẩn theo quyền dữ liệu/);

  // Only when input explicitly provides a rights hidden reason does LOCAL render "Ẩn theo quyền dữ liệu".
  const cccLocalHtml = vc.renderTickerValuationMethodsHtml("CCC", records.CCC, { session: "2026-12-17", publicationSurface: "LOCAL" });
  assert.match(stripTags(cccLocalHtml), /Ẩn theo quyền dữ liệu/);
  assert.match(cccLocalHtml, /data-vc-usable="false"/);
});

test("Producer STATUS_ONLY/DENY projections never count as value-available and render the distribution split", () => {
  const withheld = { status: "RESEARCH_USABLE", value: null, distribution_status: "STATUS_ONLY", value_redacted_for_public: true };
  const cls = vc.classifyMethodRecord("P/B_CURRENT_RESEARCH", withheld);
  assert.equal(cls.hasUsableValue, false);
  assert.equal(cls.coverageBucket, "research_eligible_no_value");
  const denied = vc.classifyMethodRecord("P/B_CURRENT_RESEARCH", { availability: "UNAVAILABLE", value: null, distribution_status: "DENY", value_available: true });
  assert.equal(denied.hasUsableValue, false);

  const summary = {
    status: "AVAILABLE", as_of_session: "2026-12-17", denominator: 2, publication_surface: "LOCAL",
    metrics: [{ method_id: "P/B_CURRENT_RESEARCH", usable: 0, official: 0, research: 0, proxy: 0,
      research_eligible_no_value: 2, research_eligible_withheld_by_distribution: 2, blocked: 0, missing: 0, not_applicable: 0, top_blockers: [] }],
  };
  const html = vc.renderMarketCoverageHtml(summary, "2026-12-17", { publicationSurface: "LOCAL" });
  assert.match(html, /data-vc-withheld-by-distribution="2"/);
  assert.match(html.replace(/<[^>]+>/g, ""), /2 giữ lại theo quyền phân phối/);

  // Older summaries without the split render unchanged.
  delete summary.metrics[0].research_eligible_withheld_by_distribution;
  assert.doesNotMatch(vc.renderMarketCoverageHtml(summary, "2026-12-17", { publicationSurface: "LOCAL" }), /data-vc-withheld-by-distribution/);
});
