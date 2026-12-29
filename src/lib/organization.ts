import messages from "../../messages/en.json";

export const organization = {
  name: "Stichting Pharma4Ghana",
  registrationNumber: messages.footer.CoC.number,
  rsin: messages.footer.RSIN.number,
  email: messages.footer.emailAddress,
  logoPath: "/images/Pharma4Ghana.png",
} as const;
