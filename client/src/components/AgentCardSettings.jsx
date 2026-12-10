// AgentCardSettings.jsx
// Account → Producer Page: the page a lead lands on right after verifying
// their number. Settings on the left (photo, bio, link), a live preview on
// the right of each brand's page (GSQ Website, Keyley Website) at phone or
// desktop width.
import React from 'react';
import {
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Radio,
  RadioGroup,
  Slider,
  Tab,
  Tabs,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Paper,
  Typography,
} from '@mui/material';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { enqueueSnackbar } from 'notistack';

import { patchAccount } from '../utils/query';
import {
  BIO_MAX,
  BIO_PRESETS,
  bioProblem,
  normalizeBio,
  presetFor,
} from '../utils/bio';
import { stringToColor } from '../utils/helpers';
import {
  SNACKBAR_ERROR_OPTIONS,
  SNACKBAR_SUCCESS_OPTIONS,
} from '../utils/constants';
import PageLoader from './PageLoader';
import {
  BORDER,
  DIVIDER,
  INK,
  MONO,
  SANS,
  labelSx,
} from '../views/marketplace/ui';

const CROP_SIZE = 260;
const MAX_ZOOM = 3;

// The preview renders the real page at a real viewport width, then scales it
// to fit the card, so it never crops or reflows. Both modes share one height
// so switching doesn't make the page jump.
const PREVIEW_HEIGHT = 680;
const VIEWPORT_WIDTH = { mobile: 390, desktop: 1280 };

// Each brand's producer page, at <origin>/agents/<slug>. With ?preview (this
// tab) GSQ hides its scrollbar and Keyley shows the funnel's last screen for
// this agent; without it, both are pages the agent can share.
const IS_PRODUCTION = import.meta.env.MODE === 'production';
const PRODUCER_PAGES = {
  gsq: {
    label: 'GSQ Website',
    host: IS_PRODUCTION ? 'getseniorquotes.com' : 'life-quoter-staging.web.app',
    origin: IS_PRODUCTION
      ? 'https://getseniorquotes.com'
      : 'http://life-quoter-staging.web.app',
  },
  keyley: {
    label: 'Keyley Website',
    host: IS_PRODUCTION ? 'keyley.com' : 'keyley-staging.web.app',
    origin: IS_PRODUCTION
      ? 'https://keyley.com'
      : 'https://keyley-staging.web.app',
  },
};

const getInitials = (name) => {
  if (!name) return '?';
  const words = name.trim().split(' ');
  if (words.length === 1) return words[0][0].toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
};

// One labelled row of the settings card: label and action on top, value below.
function SettingRow({ label, action, children }) {
  return (
    <Box sx={{ py: 2.25, borderTop: `1px solid ${DIVIDER}` }}>
      <Stack
        direction='row'
        alignItems='center'
        justifyContent='space-between'
        sx={{ minHeight: 28, mb: 1 }}
      >
        <Typography sx={labelSx}>{label}</Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
}

const rowActionSx = {
  minWidth: 0,
  px: 1,
  py: 0.25,
  textTransform: 'none',
  fontWeight: 600,
  fontSize: '0.8125rem',
};

// One producer page link: brand on top, address below, copy and open beside.
function PageLink({ label, address, url, onCopy }) {
  return (
    <Stack direction='row' alignItems='center' spacing={1}>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant='body2' sx={{ fontWeight: 600 }}>
          {label}
        </Typography>
        <Typography
          variant='body2'
          noWrap
          title={address}
          sx={{
            fontFamily: MONO,
            fontSize: '0.75rem',
            color: 'text.secondary',
          }}
        >
          {address}
        </Typography>
      </Box>
      <Stack direction='row' spacing={0.25} sx={{ mr: -0.5, flexShrink: 0 }}>
        <Tooltip title='Copy link' arrow>
          <IconButton
            size='small'
            aria-label={`Copy ${label} link`}
            onClick={() => onCopy(url)}
          >
            <ContentCopyOutlinedIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Tooltip>
        <Tooltip title='Open in a new tab' arrow>
          <IconButton
            size='small'
            aria-label={`Open ${label} in a new tab`}
            component='a'
            href={url}
            target='_blank'
            rel='noopener noreferrer'
          >
            <OpenInNewOutlinedIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Tooltip>
      </Stack>
    </Stack>
  );
}

// The live page at exactly `width`. The ?preview param tells the page it's
// framed here, and it hides its own scrollbar (gsq-web), so nothing is
// guessed or clipped on this side.
function PageFrame({ url, width, height, loaded, onLoad }) {
  return (
    <Box
      sx={{
        position: 'relative',
        width,
        height,
        overflow: 'hidden',
        bgcolor: '#FFFFFF',
      }}
    >
      {url && (
        <Box
          key={url}
          component='iframe'
          src={url}
          title='Producer page preview'
          onLoad={onLoad}
          sx={{
            display: 'block',
            width,
            height,
            border: 0,
            visibility: loaded ? 'visible' : 'hidden',
          }}
        />
      )}
      {!loaded && (
        <Stack
          alignItems='center'
          justifyContent='center'
          sx={{ position: 'absolute', inset: 0 }}
        >
          <PageLoader
            inline
            size='sm'
            minHeight={0}
            caption={url ? 'Loading preview…' : 'Preparing preview…'}
          />
        </Stack>
      )}
    </Box>
  );
}

export default function AgentCardSettings({ accountData, agentData }) {
  const [bioOpen, setBioOpen] = React.useState(false);
  const [imageOpen, setImageOpen] = React.useState(false);
  const [previewBrand, setPreviewBrand] = React.useState('gsq');
  const [previewMode, setPreviewMode] = React.useState('mobile');
  const [previewLoaded, setPreviewLoaded] = React.useState(false);
  const [previewVersion, setPreviewVersion] = React.useState(0);
  const [preparedSlug, setPreparedSlug] = React.useState('');
  const [prepareFailed, setPrepareFailed] = React.useState(false);
  const [stageWidth, setStageWidth] = React.useState(0);
  const [imageSrc, setImageSrc] = React.useState('');
  const [imageScale, setImageScale] = React.useState(1);
  const [imageOffset, setImageOffset] = React.useState({ x: 0, y: 0 });
  const [imageSize, setImageSize] = React.useState({ width: 0, height: 0 });
  const [dragStart, setDragStart] = React.useState(null);
  const [bioDraft, setBioDraft] = React.useState('');
  const [bioChoice, setBioChoice] = React.useState('custom');
  const cropImageRef = React.useRef(null);
  const cropPreviewRef = React.useRef(null);
  const stageRef = React.useRef(null);
  const preparingRef = React.useRef(false);
  const queryClient = useQueryClient();

  // The server only accepts account writes for the signed-in email, the same
  // one Profile loads the account with; the agents row can differ (e.g. case).
  const authEmail = useSelector((state) => state?.user?.user?.email);
  const accountEmail = authEmail || agentData?.email;
  const slug = accountData?.slug || preparedSlug;
  // No account yet (Profile still shows the tabs on a 404): nothing to save
  // to or preview until it's set up.
  const hasAccount = Boolean(accountData);

  // The page address is made on the first save; make it now if this agent
  // has never saved, so the preview has something to load.
  React.useEffect(() => {
    if (!hasAccount || slug || !accountEmail || preparingRef.current) {
      return;
    }
    preparingRef.current = true;
    patchAccount({ data: { email: accountEmail } })
      .then((updatedAccount) => {
        if (!updatedAccount?.slug) setPrepareFailed(true);
        setPreparedSlug(updatedAccount?.slug || '');
        queryClient.invalidateQueries({ queryKey: ['account'] });
      })
      // Not something the agent did, so no toast: the tab says it instead.
      .catch(() => setPrepareFailed(true));
  }, [hasAccount, slug, accountEmail, queryClient]);

  React.useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => setStageWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { mutate: saveProfile, isPending } = useMutation({
    mutationFn: patchAccount,
    onSuccess: () => {
      enqueueSnackbar('Profile updated!', SNACKBAR_SUCCESS_OPTIONS);
      queryClient.invalidateQueries({ queryKey: ['account'] });
      setBioOpen(false);
      setImageOpen(false);
      setImageSrc('');
      setPreviewLoaded(false);
      setPreviewVersion((version) => version + 1);
    },
    onError: (error) => {
      const message = error?.userMessage || 'Failed to update profile.';
      enqueueSnackbar(message, SNACKBAR_ERROR_OPTIONS);
    },
  });

  const openBioEditor = () => {
    const current = accountData?.bio || '';
    const preset = presetFor(current);
    setBioChoice(preset ? preset.id : current ? 'custom' : BIO_PRESETS[0].id);
    setBioDraft(preset ? '' : current);
    setBioOpen(true);
  };

  const chosenBio =
    bioChoice === 'custom'
      ? bioDraft
      : BIO_PRESETS.find((preset) => preset.id === bioChoice)?.text || '';
  const customBioProblem = bioChoice === 'custom' ? bioProblem(bioDraft) : null;
  const customBioLength = normalizeBio(bioDraft).length;

  const selectImage = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      enqueueSnackbar(
        'Choose a JPG, PNG, or WebP image.',
        SNACKBAR_ERROR_OPTIONS,
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageSrc(reader.result);
      setImageScale(1);
      setImageOffset({ x: 0, y: 0 });
      setImageSize({ width: 0, height: 0 });
    };
    reader.readAsDataURL(file);
  };

  const closeImageEditor = () => {
    setImageOpen(false);
    setImageSrc('');
    setImageScale(1);
    setImageOffset({ x: 0, y: 0 });
    setImageSize({ width: 0, height: 0 });
    setDragStart(null);
  };

  const clampImageOffset = (offset, scale = imageScale) => {
    const overflowX = Math.max(0, (imageSize.width * scale - CROP_SIZE) / 2);
    const overflowY = Math.max(0, (imageSize.height * scale - CROP_SIZE) / 2);
    return {
      x: Math.min(overflowX, Math.max(-overflowX, offset.x)),
      y: Math.min(overflowY, Math.max(-overflowY, offset.y)),
    };
  };

  const previewImageScale = (value) => {
    const nextOffset = clampImageOffset(imageOffset, value);
    if (cropPreviewRef.current) {
      cropPreviewRef.current.style.transform = `translate(${nextOffset.x}px, ${nextOffset.y}px) scale(${value})`;
    }
  };

  const uploadImage = () => {
    const imageEl = cropImageRef.current;
    if (!imageEl) return;
    const outputSize = 400;
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const context = canvas.getContext('2d');
    const baseScale = Math.max(
      CROP_SIZE / imageEl.naturalWidth,
      CROP_SIZE / imageEl.naturalHeight,
    );
    const outputScale = outputSize / CROP_SIZE;
    const drawWidth =
      imageEl.naturalWidth * baseScale * imageScale * outputScale;
    const drawHeight =
      imageEl.naturalHeight * baseScale * imageScale * outputScale;
    context.drawImage(
      imageEl,
      (outputSize - drawWidth) / 2 + imageOffset.x * outputScale,
      (outputSize - drawHeight) / 2 + imageOffset.y * outputScale,
      drawWidth,
      drawHeight,
    );
    saveProfile({
      data: {
        email: accountEmail,
        image: {
          data: canvas.toDataURL('image/jpeg', 0.9),
          contentType: 'image/jpeg',
        },
      },
    });
  };

  const previewUrl = slug
    ? `${PRODUCER_PAGES[previewBrand].origin}/agents/${slug}?preview=${previewVersion}`
    : '';

  const copyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      enqueueSnackbar('Link copied', SNACKBAR_SUCCESS_OPTIONS);
    } catch {
      // Clipboard access denied (e.g. non-secure context); nothing to surface.
    }
  };

  const changePreviewBrand = (_, value) => {
    // A different page: its iframe remounts and reports onLoad again.
    setPreviewLoaded(false);
    setPreviewBrand(value);
  };

  const changePreviewMode = (_, value) => {
    // The same iframe just resizes, so it stays loaded: no new onLoad comes.
    if (value) setPreviewMode(value);
  };

  const viewportWidth = VIEWPORT_WIDTH[previewMode];
  const previewScale = Math.min(1, stageWidth / viewportWidth);
  const previewHeight = PREVIEW_HEIGHT / (previewScale || 1);

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md: '360px minmax(0, 1fr)',
        },
        gap: 3,
        alignItems: 'start',
      }}
    >
      {/* Settings */}
      <Paper variant='outlined' sx={{ p: 3, pb: 1 }}>
        <Stack
          direction='row'
          justifyContent='space-between'
          alignItems='flex-start'
          spacing={2}
          mb={2.5}
        >
          <Box>
            {/* Card titles inside a tab: the CRM's small label, as on the
                Leads tab; serif is for page and dialog headings. */}
            <Typography
              component='h3'
              sx={{ ...labelSx, fontSize: '0.8rem', color: INK }}
            >
              Producer Page
            </Typography>
            <Typography
              variant='caption'
              sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}
            >
              Leads see this right after verifying their number.
            </Typography>
          </Box>
        </Stack>

        <SettingRow
          label='Photo'
          action={
            <Button
              size='small'
              onClick={() => setImageOpen(true)}
              sx={rowActionSx}
            >
              {accountData?.imageUrl ? 'Replace' : 'Add photo'}
            </Button>
          }
        >
          <Stack direction='row' spacing={2} alignItems='center'>
            <Avatar
              src={accountData?.imageUrl || undefined}
              sx={{
                width: 56,
                height: 56,
                bgcolor: stringToColor(agentData?.name || ''),
                fontSize: 20,
              }}
            >
              {getInitials(agentData?.name)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant='body2' sx={{ fontWeight: 600 }} noWrap>
                {agentData?.name}
              </Typography>
              <Typography variant='caption' color='text.secondary'>
                {accountData?.imageUrl
                  ? 'Shown beside your name and Call Now.'
                  : 'A clear, friendly headshot works best.'}
              </Typography>
            </Box>
          </Stack>
        </SettingRow>

        <SettingRow
          label='Bio'
          action={
            <Button size='small' onClick={openBioEditor} sx={rowActionSx}>
              {accountData?.bio ? 'Edit' : 'Add bio'}
            </Button>
          }
        >
          <Typography
            variant='body2'
            sx={{
              lineHeight: 1.65,
              color: accountData?.bio ? 'text.primary' : 'text.secondary',
            }}
          >
            {accountData?.bio ||
              'In 1-2 sentences, tell a potential client who you are and why you do this work.'}
          </Typography>
        </SettingRow>

        <SettingRow label='Links'>
          {slug ? (
            <Stack spacing={1.5}>
              {Object.entries(PRODUCER_PAGES).map(
                ([brand, { label, host, origin }]) => (
                  <PageLink
                    key={brand}
                    label={label}
                    address={`${host}/agents/${slug}`}
                    url={`${origin}/agents/${slug}`}
                    onCopy={copyLink}
                  />
                ),
              )}
            </Stack>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              {hasAccount && !prepareFailed ? 'Preparing…' : 'Not set up yet'}
            </Typography>
          )}
        </SettingRow>
      </Paper>

      {/* Preview */}
      <Paper
        variant='outlined'
        sx={{
          overflow: 'hidden',
          position: { md: 'sticky' },
          top: { md: 24 },
        }}
      >
        <Stack
          direction='row'
          alignItems='center'
          justifyContent='space-between'
          sx={{
            pl: 1,
            pr: 2.5,
            borderBottom: '1px solid',
            borderColor: BORDER,
          }}
        >
          {/* Which page (brand) outranks how it's viewed (device), so the
              brands are tabs like the Account tabs and the device a toggle. */}
          <Tabs
            value={previewBrand}
            onChange={changePreviewBrand}
            sx={{
              minHeight: 52,
              '& .MuiTab-root': {
                minHeight: 52,
                minWidth: 0,
                px: 1.5,
                textTransform: 'none',
                fontFamily: SANS,
                fontSize: '0.875rem',
                fontWeight: 600,
                color: 'text.secondary',
                '&.Mui-selected': { color: 'text.primary' },
              },
              '& .MuiTabs-indicator': {
                backgroundColor: 'text.primary',
                height: 2.5,
                borderRadius: '2px 2px 0 0',
              },
            }}
          >
            {Object.entries(PRODUCER_PAGES).map(([brand, { label }]) => (
              <Tab key={brand} value={brand} label={label} />
            ))}
          </Tabs>
          <ToggleButtonGroup
            size='small'
            exclusive
            value={previewMode}
            onChange={changePreviewMode}
          >
            <ToggleButton value='mobile'>Mobile</ToggleButton>
            <ToggleButton value='desktop'>Desktop</ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        <Box
          ref={stageRef}
          sx={{
            height: PREVIEW_HEIGHT,
            display: 'flex',
            justifyContent: 'center',
            overflow: 'hidden',
            bgcolor: previewMode === 'mobile' ? '#F7F8FA' : '#FFFFFF',
          }}
        >
          {(!hasAccount || (!slug && prepareFailed)) && (
            <Stack
              alignItems='center'
              justifyContent='center'
              spacing={0.5}
              sx={{ height: '100%' }}
            >
              <Typography variant='body2' sx={{ fontWeight: 600 }}>
                {hasAccount
                  ? 'Your producer page isn’t ready'
                  : 'No producer page yet'}
              </Typography>
              <Typography variant='caption' color='text.secondary'>
                {hasAccount
                  ? 'Refresh to try again. If it keeps happening, contact support.'
                  : 'It appears here once your account is set up.'}
              </Typography>
            </Stack>
          )}
          {hasAccount && !(!slug && prepareFailed) && stageWidth > 0 && (
            <Box
              sx={{
                width: viewportWidth * previewScale,
                height: PREVIEW_HEIGHT,
                flexShrink: 0,
                overflow: 'hidden',
                // hairlines that mark the phone's edges without taking space
                boxShadow:
                  previewMode === 'mobile' && previewScale === 1
                    ? `-1px 0 0 ${BORDER}, 1px 0 0 ${BORDER}`
                    : 'none',
              }}
            >
              <Box
                sx={{
                  width: viewportWidth,
                  height: previewHeight,
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                }}
              >
                <PageFrame
                  url={previewUrl}
                  width={viewportWidth}
                  height={previewHeight}
                  loaded={previewLoaded}
                  onLoad={() => setPreviewLoaded(true)}
                />
              </Box>
            </Box>
          )}
        </Box>
      </Paper>

      <Dialog open={bioOpen} onClose={() => setBioOpen(false)} fullWidth>
        <DialogTitle>Choose Your Bio</DialogTitle>
        <DialogContent>
          <Typography variant='body2' color='text.secondary' sx={{ mb: 1.5 }}>
            Your bio shows on every producer page your leads see. Pick one of
            these or write your own (up to {BIO_MAX} characters).
          </Typography>
          <RadioGroup
            value={bioChoice}
            onChange={(event) => setBioChoice(event.target.value)}
          >
            {BIO_PRESETS.map((preset) => (
              <FormControlLabel
                key={preset.id}
                value={preset.id}
                control={<Radio size='small' />}
                sx={{ alignItems: 'flex-start', mb: 1.5, mr: 0 }}
                label={
                  <Box sx={{ pt: 0.75 }}>
                    <Typography variant='body2' fontWeight={600}>
                      {preset.label}
                    </Typography>
                    <Typography
                      variant='body2'
                      color='text.secondary'
                      sx={{ lineHeight: 1.6 }}
                    >
                      {preset.text}
                    </Typography>
                  </Box>
                }
              />
            ))}
            <FormControlLabel
              value='custom'
              control={<Radio size='small' />}
              sx={{ mr: 0 }}
              label={
                <Typography variant='body2' fontWeight={600}>
                  Write my own
                </Typography>
              }
            />
          </RadioGroup>
          {bioChoice === 'custom' && (
            <TextField
              autoFocus
              fullWidth
              multiline
              minRows={3}
              placeholder='In 1-2 sentences, tell a potential client who you are and how you help.'
              value={bioDraft}
              onChange={(event) =>
                setBioDraft(
                  event.target.value.replace(/\n/g, ' ').slice(0, BIO_MAX + 20),
                )
              }
              error={Boolean(bioDraft.trim()) && Boolean(customBioProblem)}
              helperText={
                (bioDraft.trim() && customBioProblem) ||
                `${customBioLength}/${BIO_MAX}. No company names, promises, links or phone numbers.${
                  accountData?.bio && !customBioLength
                    ? ' Save it empty to remove your bio.'
                    : ''
                }`
              }
              sx={{ mt: 1 }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBioOpen(false)}>Cancel</Button>
          <Button
            variant='contained'
            disabled={isPending || Boolean(customBioProblem)}
            onClick={() =>
              saveProfile({
                data: { email: accountEmail, bio: normalizeBio(chosenBio) },
              })
            }
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={imageOpen} onClose={closeImageEditor} fullWidth>
        <DialogTitle>Update Profile Photo</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1} alignItems='center'>
            {!imageSrc ? (
              <Box
                component='label'
                onDrop={(event) => {
                  event.preventDefault();
                  selectImage(event.dataTransfer.files?.[0]);
                }}
                onDragOver={(event) => event.preventDefault()}
                sx={{
                  width: '100%',
                  border: '1px dashed',
                  borderColor: 'divider',
                  borderRadius: 1,
                  py: 3,
                  textAlign: 'center',
                  cursor: 'pointer',
                }}
              >
                <FileUploadOutlinedIcon color='action' sx={{ my: 1 }} />
                <Typography variant='body2'>
                  Drag and drop a profile photo, or upload one
                </Typography>
                <Typography variant='caption' color='text.secondary'>
                  JPG, PNG, or WebP. You can crop it to a square next.
                </Typography>
                <input
                  hidden
                  type='file'
                  accept='image/jpeg,image/png,image/webp'
                  onChange={(event) => selectImage(event.target.files?.[0])}
                />
              </Box>
            ) : (
              <>
                <Box
                  onDragStart={(event) => event.preventDefault()}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDragStart({
                      x: event.clientX,
                      y: event.clientY,
                      offset: imageOffset,
                    });
                  }}
                  onPointerMove={(event) => {
                    if (!dragStart) return;
                    const nextOffset = clampImageOffset({
                      x: dragStart.offset.x + event.clientX - dragStart.x,
                      y: dragStart.offset.y + event.clientY - dragStart.y,
                    });
                    if (cropPreviewRef.current) {
                      cropPreviewRef.current.style.transform =
                        `translate(${nextOffset.x}px, ${nextOffset.y}px) ` +
                        `scale(${imageScale})`;
                    }
                  }}
                  onPointerUp={(event) => {
                    const nextOffset = dragStart
                      ? clampImageOffset({
                          x: dragStart.offset.x + event.clientX - dragStart.x,
                          y: dragStart.offset.y + event.clientY - dragStart.y,
                        })
                      : imageOffset;
                    event.currentTarget.releasePointerCapture(event.pointerId);
                    setImageOffset(nextOffset);
                    setDragStart(null);
                  }}
                  sx={{
                    width: CROP_SIZE,
                    height: CROP_SIZE,
                    overflow: 'hidden',
                    borderRadius: '50%',
                    bgcolor: 'grey.100',
                    cursor: dragStart ? 'grabbing' : 'grab',
                    touchAction: 'none',
                    userSelect: 'none',
                  }}
                >
                  <Box
                    component='img'
                    ref={cropImageRef}
                    src={imageSrc}
                    alt='Profile crop preview'
                    onLoad={(event) => {
                      cropPreviewRef.current = event.currentTarget;
                      const { naturalWidth, naturalHeight } =
                        event.currentTarget;
                      const baseScale = Math.max(
                        CROP_SIZE / naturalWidth,
                        CROP_SIZE / naturalHeight,
                      );
                      setImageSize({
                        width: naturalWidth * baseScale,
                        height: naturalHeight * baseScale,
                      });
                    }}
                    sx={{
                      width: imageSize.width || 'auto',
                      height: imageSize.height || 'auto',
                      maxWidth: 'none',
                      position: 'relative',
                      left: imageSize.width
                        ? (CROP_SIZE - imageSize.width) / 2
                        : 0,
                      top: imageSize.height
                        ? (CROP_SIZE - imageSize.height) / 2
                        : 0,
                      transform: `translate(${imageOffset.x}px, ${imageOffset.y}px) scale(${imageScale})`,
                      transformOrigin: 'center',
                      userSelect: 'none',
                      pointerEvents: 'none',
                    }}
                  />
                </Box>
                <Box sx={{ width: 500, maxWidth: '100%' }}>
                  <Typography variant='caption' color='text.secondary'>
                    Zoom
                  </Typography>
                  <Slider
                    min={1}
                    max={MAX_ZOOM}
                    step={0.05}
                    key={imageSrc}
                    defaultValue={1}
                    onChange={(_, value) => previewImageScale(value)}
                    onChangeCommitted={(_, value) => {
                      const nextOffset = clampImageOffset(imageOffset, value);
                      setImageOffset(nextOffset);
                      setImageScale(value);
                    }}
                  />
                </Box>
                <Button size='small' onClick={() => setImageSrc('')}>
                  Choose different image
                </Button>
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeImageEditor}>Cancel</Button>
          <Button
            variant='contained'
            disabled={!imageSrc || isPending}
            onClick={uploadImage}
          >
            Upload
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
