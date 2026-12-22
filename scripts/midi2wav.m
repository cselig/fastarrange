#import <Foundation/Foundation.h>
#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 3) {
            fprintf(stderr, "Usage: midi2wav <input.mid> <output.wav> [reverb_wet_pct]\n");
            return 1;
        }
        NSURL *midiURL = [NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]];
        NSURL *wavURL = [NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[2]]];
        float reverbWet = (argc >= 4) ? (float)atof(argv[3]) : 22.0f;

        double sampleRate = 44100.0;
        AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:sampleRate channels:2];
        AVAudioEngine *engine = [[AVAudioEngine alloc] init];

        AudioComponentDescription dlsDesc = {
            .componentType = kAudioUnitType_MusicDevice,
            .componentSubType = kAudioUnitSubType_DLSSynth,
            .componentManufacturer = kAudioUnitManufacturer_Apple,
            .componentFlags = 0,
            .componentFlagsMask = 0
        };

        __block AVAudioUnitMIDIInstrument *synth = nil;
        dispatch_semaphore_t sem = dispatch_semaphore_create(0);
        [AVAudioUnit instantiateWithComponentDescription:dlsDesc options:0 completionHandler:^(AVAudioUnit *unit, NSError *err) {
            if (err) {
                fprintf(stderr, "DLSSynth error: %s\n", err.localizedDescription.UTF8String);
            } else {
                synth = (AVAudioUnitMIDIInstrument *)unit;
            }
            dispatch_semaphore_signal(sem);
        }];
        dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
        if (!synth) return 1;

        AVAudioUnitReverb *reverb = [[AVAudioUnitReverb alloc] init];
        [reverb loadFactoryPreset:AVAudioUnitReverbPresetMediumChamber];
        reverb.wetDryMix = reverbWet;

        [engine attachNode:synth];
        [engine attachNode:reverb];
        [engine connect:synth to:reverb format:format];
        [engine connect:reverb to:engine.mainMixerNode format:format];
        engine.mainMixerNode.outputVolume = 0.5f;

        NSError *error = nil;
        if (![engine enableManualRenderingMode:AVAudioEngineManualRenderingModeOffline format:format maximumFrameCount:4096 error:&error]) {
            fprintf(stderr, "Manual render error: %s\n", error.localizedDescription.UTF8String);
            return 1;
        }

        AVAudioSequencer *sequencer = [[AVAudioSequencer alloc] initWithAudioEngine:engine];
        if (![sequencer loadFromURL:midiURL options:0 error:&error]) {
            fprintf(stderr, "Sequencer load error: %s\n", error.localizedDescription.UTF8String);
            return 1;
        }

        double maxDuration = 0.0;
        for (AVMusicTrack *track in sequencer.tracks) {
            track.destinationAudioUnit = synth;
            double sec = [sequencer secondsForBeats:track.lengthInBeats];
            if (sec > maxDuration) maxDuration = sec;
        }
        double totalDuration = maxDuration + 3.0;
        AVAudioFramePosition totalFrames = (AVAudioFramePosition)(totalDuration * sampleRate);

        if (![engine startAndReturnError:&error]) {
            fprintf(stderr, "Engine start error: %s\n", error.localizedDescription.UTF8String);
            return 1;
        }
        [sequencer prepareToPlay];
        if (![sequencer startAndReturnError:&error]) {
            fprintf(stderr, "Sequencer start error: %s\n", error.localizedDescription.UTF8String);
            return 1;
        }

        [[NSFileManager defaultManager] removeItemAtURL:wavURL error:nil];
        NSDictionary *outSettings = @{
            AVFormatIDKey: @(kAudioFormatLinearPCM),
            AVSampleRateKey: @(sampleRate),
            AVNumberOfChannelsKey: @(2),
            AVLinearPCMBitDepthKey: @(16),
            AVLinearPCMIsFloatKey: @NO,
            AVLinearPCMIsBigEndianKey: @NO,
            AVLinearPCMIsNonInterleaved: @NO
        };
        AVAudioFile *outFile = [[AVAudioFile alloc] initForWriting:wavURL settings:outSettings error:&error];
        if (!outFile) {
            fprintf(stderr, "AVAudioFile error: %s\n", error.localizedDescription.UTF8String);
            return 1;
        }

        AVAudioPCMBuffer *buffer = [[AVAudioPCMBuffer alloc] initWithPCMFormat:engine.manualRenderingFormat frameCapacity:engine.manualRenderingMaximumFrameCount];

        while (engine.manualRenderingSampleTime < totalFrames) {
            AVAudioFrameCount framesToRender = (AVAudioFrameCount)MIN((AVAudioFramePosition)buffer.frameCapacity, totalFrames - engine.manualRenderingSampleTime);
            AVAudioEngineManualRenderingStatus status = [engine renderOffline:framesToRender toBuffer:buffer error:&error];
            if (status == AVAudioEngineManualRenderingStatusSuccess) {
                if (![outFile writeFromBuffer:buffer error:&error]) {
                    fprintf(stderr, "Write error: %s\n", error.localizedDescription.UTF8String);
                    return 1;
                }
            } else if (status == AVAudioEngineManualRenderingStatusError) {
                fprintf(stderr, "Render error: %s\n", error.localizedDescription.UTF8String);
                return 1;
            }
        }

        [sequencer stop];
        [engine stop];
    }
    return 0;
}
