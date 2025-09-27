// API configuration
const API_BASE_URL = window.location.hostname === 'localhost' 
  ? 'http://localhost:3001'
  : ''; // Use relative URLs in production

export { API_BASE_URL };

// Note: Control token should be obtained from server session or cookie
// For MVP, we'll use a server-side endpoint to get the token
export const getControlToken = async (): Promise<string> => {
  // In production, this would get the token from a secure session endpoint
  // For now, return null to require manual configuration
  throw new Error('Control token must be configured by administrator');
};