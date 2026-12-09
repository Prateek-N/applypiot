/**
 * About 40 common ATS questions (F1.2). Answers start empty: I fill them in Settings → Answer bank.
 * `sensitive` entries are encrypted at rest and never auto-submitted unless marked auto_ok.
 */
export interface SeedAnswer {
  q: string;
  aliases: string[];
  type: "text" | "yes_no" | "choice" | "number";
  sensitive?: boolean;
}

export const SEED_ANSWERS: SeedAnswer[] = [
  {
    q: "Are you legally authorized to work in this country?",
    aliases: [
      "Work authorization",
      "Are you legally authorized to work in the United States?",
      "Are you authorized to work in the US?",
      "Do you have the legal right to work in this country?",
    ],
    type: "yes_no",
  },
  {
    q: "Will you now or in the future require sponsorship for employment visa status?",
    aliases: [
      "Do you require visa sponsorship?",
      "Will you require sponsorship?",
      "Will you now or in the future require visa sponsorship?",
      "Sponsorship required",
    ],
    type: "yes_no",
  },
  {
    q: "What is your notice period?",
    aliases: ["Notice period", "How much notice do you need to give?"],
    type: "text",
  },
  {
    q: "When can you start?",
    aliases: ["Earliest start date", "Available start date", "When are you available to start?"],
    type: "text",
  },
  {
    q: "What are your salary expectations?",
    aliases: [
      "Desired salary",
      "Expected salary",
      "Salary expectations",
      "What is your desired compensation?",
      "Compensation expectations",
    ],
    type: "text",
    sensitive: true,
  },
  {
    q: "What is your current salary?",
    aliases: ["Current compensation", "Current CTC"],
    type: "text",
    sensitive: true,
  },
  {
    q: "Are you willing to relocate?",
    aliases: ["Open to relocation", "Would you consider relocating?", "Willing to relocate"],
    type: "yes_no",
  },
  {
    q: "Are you open to working in the office?",
    aliases: ["Are you able to work on-site?", "Hybrid work", "Can you work in office 3 days a week?"],
    type: "yes_no",
  },
  { q: "Are you open to remote work?", aliases: ["Remote work preference"], type: "yes_no" },
  {
    q: "Are you at least 18 years of age?",
    aliases: ["Are you over 18?", "Are you 18 or older?"],
    type: "yes_no",
  },
  {
    q: "How many years of professional experience do you have?",
    aliases: ["Years of experience", "Total years of experience", "Years of relevant experience"],
    type: "number",
  },
  {
    q: "What is your highest level of education?",
    aliases: ["Highest degree", "Education level"],
    type: "choice",
  },
  {
    q: "How did you hear about this job?",
    aliases: ["How did you hear about us?", "Source", "Where did you find this job?", "Referral source"],
    type: "text",
  },
  {
    q: "Have you previously worked for this company?",
    aliases: ["Have you ever worked here before?", "Former employee"],
    type: "yes_no",
  },
  {
    q: "Were you referred by a current employee?",
    aliases: ["Referral", "Employee referral", "Who referred you?"],
    type: "text",
  },
  { q: "LinkedIn profile", aliases: ["LinkedIn URL", "LinkedIn"], type: "text" },
  { q: "GitHub profile", aliases: ["GitHub URL", "GitHub"], type: "text" },
  {
    q: "Portfolio or personal website",
    aliases: ["Website", "Portfolio URL", "Personal website"],
    type: "text",
  },
  { q: "What are your preferred pronouns?", aliases: ["Pronouns"], type: "text", sensitive: true },
  { q: "Gender", aliases: ["What is your gender?", "Gender identity"], type: "choice", sensitive: true },
  {
    q: "Race / Ethnicity",
    aliases: ["Race", "Ethnicity", "What is your race/ethnicity?", "Are you Hispanic or Latino?"],
    type: "choice",
    sensitive: true,
  },
  {
    q: "Veteran status",
    aliases: ["Are you a protected veteran?", "Protected veteran status", "Military service"],
    type: "choice",
    sensitive: true,
  },
  {
    q: "Disability status",
    aliases: ["Do you have a disability?", "Voluntary self-identification of disability"],
    type: "choice",
    sensitive: true,
  },
  {
    q: "Sexual orientation",
    aliases: ["How do you describe your sexual orientation?"],
    type: "choice",
    sensitive: true,
  },
  { q: "Date of birth", aliases: ["DOB", "Birth date"], type: "text", sensitive: true },
  {
    q: "Do you have a valid driver's license?",
    aliases: ["Driver's license", "Do you hold a driving licence?"],
    type: "yes_no",
  },
  {
    q: "Are you willing to travel?",
    aliases: ["Travel requirement", "Percentage of travel you are willing to do"],
    type: "text",
  },
  {
    q: "Are you willing to undergo a background check?",
    aliases: ["Background check consent", "Do you consent to a background check?"],
    type: "yes_no",
  },
  { q: "Are you willing to take a drug test?", aliases: ["Drug screening"], type: "yes_no" },
  {
    q: "Do you have any non-compete or non-solicitation agreements?",
    aliases: ["Non-compete agreement"],
    type: "text",
    sensitive: true,
  },
  { q: "What is your preferred name?", aliases: ["Preferred first name", "Nickname"], type: "text" },
  { q: "Current company", aliases: ["Current employer", "Most recent employer"], type: "text" },
  { q: "Current job title", aliases: ["Current title", "Most recent title"], type: "text" },
  { q: "What timezone are you in?", aliases: ["Time zone", "Timezone"], type: "text" },
  {
    q: "What languages do you speak?",
    aliases: ["Languages", "Language proficiency", "Do you speak English fluently?"],
    type: "text",
  },
  { q: "Are you currently employed?", aliases: ["Employment status"], type: "yes_no" },
  {
    q: "Why are you looking for a new role?",
    aliases: ["Reason for leaving", "Why are you leaving your current job?"],
    type: "text",
  },
  {
    q: "Do you agree to the privacy policy?",
    aliases: ["Privacy notice acknowledgement", "Data processing consent"],
    type: "yes_no",
  },
  { q: "Can you provide references?", aliases: ["References available"], type: "yes_no" },
  {
    q: "Are you a citizen of this country?",
    aliases: ["Citizenship", "Country of citizenship"],
    type: "text",
    sensitive: true,
  },
  {
    q: "Address",
    aliases: ["Street address", "Home address", "Mailing address"],
    type: "text",
    sensitive: true,
  },
  { q: "Postal code", aliases: ["ZIP code", "Zip", "Postcode"], type: "text" },
];
