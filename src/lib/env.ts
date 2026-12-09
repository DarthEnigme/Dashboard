/**
 * One of Dashboard's own environment variables (build info and test hooks): DASHBOARD_<name>, or
 * PAGE_<name>, its name before the rename, which older containers and setups still pass.
 * HOMEPAGE_* variables are a separate family, kept for Homepage compatibility.
 */
export const ownEnv = (name: string): string | undefined => process.env[`DASHBOARD_${name}`] ?? process.env[`PAGE_${name}`];
