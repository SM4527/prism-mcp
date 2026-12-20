/** Every tool each Prism app offers, by app name. */
export const APP_TOOLS: Record<string, readonly string[]> = {
  folioprism: [
    "folioprism_summary",
    "folioprism_prism_view",
    "folioprism_top_stocks",
    "folioprism_stock_exposure",
    "folioprism_fund_overlap",
    "folioprism_data_quality",
    "folioprism_drift",
  ],
  signalprism: [
    "signalprism_recent",
    "signalprism_clusters",
    "signalprism_ticker",
    "signalprism_investor_activity",
    "signalprism_investor_profile",
    "signalprism_investor_changes",
    "signalprism_status",
  ],
};
