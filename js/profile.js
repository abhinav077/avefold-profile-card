// Single source of truth for the profile. The page, the vCard and the GitHub panel all read from here.
export const profile = {
  firstName: "Abhinav",
  lastName: "Sirohi",
  role: "Software Developer",
  currentPosition: "Frontend Developer",
  company: "Nolox",
  city: "Greater Noida",
  region: "Uttar Pradesh",
  country: "India",
  email: "abhinavsirohi077@gmail.com",
  githubUser: "abhinav077",
  links: {
    github: "https://github.com/abhinav077",
    linkedin: "https://www.linkedin.com/in/abhinav-sirohi-a34b67303",
    leetcode: "https://leetcode.com/u/abhinavsirohii/",
  },
  summary: "Software developer building scalable web applications and fast, efficient software.",
};

export const fullName = `${profile.firstName} ${profile.lastName}`;
