/** Address of an uploaded profile picture, or a neutral picture when there is none. */
export const photoUrl = (path) => (path ? `${import.meta.env.VITE_API_URL}${path}` : '/profileplaceholder.png');
