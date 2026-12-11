import { ENVIRONMENT } from "../config";
import { toSentenceCase } from "./helper";

export const onboardingInviteTemplate = ({
  name = "there",
  link,
}: {
  name?: string;
  link: string;
}) => `
<h4>Hello ${toSentenceCase(name)},</h4>
<p style="margin-top: 16px">
  You've been invited to the ${ENVIRONMENT.APP.NAME} admin dashboard. Use the
  link below to set your password. It expires in 1 hour.
</p>
<p style="margin-top: 24px">
  <a href="${link}" target="_blank">Start onboarding &rarr;</a>
</p>
<p style="margin-top: 24px; font-size: 13px">
  If the link doesn't work, copy and paste this into your browser:<br />
  <span style="word-break: break-all">${link}</span>
</p>
`;

interface ILoginLockedTemplate {
  name?: string;
  attempts: number;
  minutes: number;
  device: string;
  location: string;
  time: string;
}

export const loginLockedTemplate = ({
  name = "there",
  attempts,
  minutes,
  device,
  location,
  time,
}: ILoginLockedTemplate) => `
<h4>Hello ${toSentenceCase(name)},</h4>
<p style="margin-top: 16px">
  We noticed ${attempts} failed sign-in attempts on your ${ENVIRONMENT.APP.NAME}
  account. To protect it, we've temporarily locked sign-in for the next
  ${minutes} minutes. You can try again after that.
</p>

<table style="margin-top: 24px; font-size: 14px; line-height: 1.9">
  <tr>
    <td style="font-weight: bold; padding-right: 12px">Device:</td>
    <td>${device}</td>
  </tr>
  <tr>
    <td style="font-weight: bold; padding-right: 12px">Location:</td>
    <td>${location}</td>
  </tr>
  <tr>
    <td style="font-weight: bold; padding-right: 12px">Time:</td>
    <td>${time}</td>
  </tr>
</table>

<p style="margin-top: 24px">
  If this was you, no action is needed — just wait and try again. If it wasn't,
  please change your password as soon as the lock lifts and send a message to
  <a href="mailto:${ENVIRONMENT.APP.EMAIL}">${ENVIRONMENT.APP.EMAIL}</a>.
</p>
`;

// Short plain message to a customer, e.g. a selfie KYC decision
export const quickMessageTemplate = ({
  name = "there",
  message,
}: {
  name?: string;
  message: string;
}) => `
<h4>Hello ${toSentenceCase(name)},</h4>
<p style="margin-top: 16px">${message}</p>
<p style="margin-top: 24px; font-size: 13px">
  Questions? Reach us at
  <a href="mailto:${ENVIRONMENT.APP.EMAIL}">${ENVIRONMENT.APP.EMAIL}</a>.
</p>
`;
