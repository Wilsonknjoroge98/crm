// LeadJourney.jsx
// "How it works": the lead's trip, in order. They pick a quote, you get the
// record, they meet you on your producer page, and we keep you posted. It
// opens the page, ahead of the fresh and aged numbers, because it answers
// "where are these coming from?" for both products.
import Box from '@mui/material/Box';
import { GsqLink, HAIRLINE } from './blocks';
import AfterTheLead from './AfterTheLead';
import ProducerPage from './ProducerPage';
import SampleLeadSection from './SampleLead';

export default function LeadJourney() {
  return (
    <Box
      id='how-it-works'
      sx={{ width: '100%', borderTop: `1px solid ${HAIRLINE}` }}
    >
      <SampleLeadSection
        eyebrow='Where your leads come from'
        title='A full quote record, not a name and number'
        intro={
          <>
            Most of our leads come from <GsqLink /> (GSQ), where seniors compare
            general life rates and get matched with a licensed agent. They pick a plan
            and tell us why. You get all of it.
          </>
        }
      />
      <ProducerPage />
      <AfterTheLead />
    </Box>
  );
}
