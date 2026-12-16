declare module "*/extension/token.js" {
  export function siteVariants(siteUrl: string): string[];
  export function decodeTokenUrl(url: string): { signature: string; token: string; privateToken?: string } | null;
  export function signedFor(signature: string, siteUrl: string, passport: string): boolean;
  export function parseLaunchRedirect(redirectUrl: string, siteUrl: string, passport: string): { token: string; privateToken?: string; verified: boolean } | null;
}
