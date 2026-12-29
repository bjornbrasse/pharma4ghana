export function getStripeDonationConfig() {
  const enabled = process.env.NEXT_PUBLIC_DONATIONS_ENABLED === "true";
  const monthlyEnabled = process.env.NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED === "true";

  return {
    enabled,
    currency: "eur" as const,
    donations: {
      single: { frequency: "once" as const },
      ...(monthlyEnabled ? { monthly: { frequency: "monthly" as const } } : {}),
    },
  };
}

const donationConfig = getStripeDonationConfig();
export const paymentFunctionAvailable = donationConfig.enabled;
export const monthlyDonationFunctionAvailable = Boolean(donationConfig.donations.monthly);
export function isDonationFrequencyAvailable(
  frequency: "monthly" | "once",
  flags = {
    donationsEnabled: paymentFunctionAvailable,
    monthlyDonationsEnabled: monthlyDonationFunctionAvailable,
  },
) {
  return flags.donationsEnabled && (frequency === "once" || flags.monthlyDonationsEnabled);
}
