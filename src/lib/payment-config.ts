export const paymentFunctionAvailable = process.env.NEXT_PUBLIC_DONATIONS_ENABLED === "true";

export const monthlyDonationFunctionAvailable =
  process.env.NEXT_PUBLIC_MONTHLY_DONATIONS_ENABLED === "true";

export function isDonationFrequencyAvailable(
  frequency: "monthly" | "once",
  flags = {
    donationsEnabled: paymentFunctionAvailable,
    monthlyDonationsEnabled: monthlyDonationFunctionAvailable,
  },
) {
  return flags.donationsEnabled && (frequency === "once" || flags.monthlyDonationsEnabled);
}
